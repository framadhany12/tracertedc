import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsOptional, Matches } from 'class-validator';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { AuthUser, CurrentUser, Public, Roles } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';

/** `tahun=semua` (bawaan) atau tahun lulus 4 digit. `year` diterima untuk klien lama. */
class YearQuery {
  @IsOptional() @Matches(/^(semua|\d{4})$/, { message: 'tahun harus "semua" atau 4 digit.' }) tahun?: string;
  @IsOptional() @Matches(/^\d{4}$/) year?: string;
}

class DashboardQuery extends YearQuery {
  /** Filter satu program studi; hanya berlaku untuk super admin & admin universitas. */
  @IsOptional() @Matches(/^\d{1,19}$/, { message: 'prodi harus berupa ID.' }) prodi?: string;
}

class ProgramQuery {
  @IsOptional() @Matches(/^\d{1,19}$/, { message: 'prodi harus berupa ID.' }) prodi?: string;
}

type Year = number | null; // null = semua tahun
type Scope = { ids: bigint[] | null; key: string; sql: Prisma.Sql; where: object; programWhere: object; jobSql: Prisma.Sql };

const TTL_MS = 60_000;
const n = (v: unknown) => Number(v ?? 0);
const rate = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : null);
const parseYear = (q: YearQuery): Year => {
  const v = q.tahun ?? q.year;
  return v && v !== 'semua' ? Number(v) : null;
};

/**
 * Jawaban kuesioner dibaca dari respons terkirim TERBARU tiap alumni, supaya alumni yang mengisi di
 * beberapa periode tidak dihitung dua kali. Pilihan disimpan sebagai array id opsi (string).
 */
const LATEST_RESPONSE = Prisma.sql`r.submitted_at IS NOT NULL AND r.id = (
  SELECT r2.id FROM tracer_responses r2 WHERE r2.alumni_id = r.alumni_id AND r2.submitted_at IS NOT NULL
  ORDER BY r2.submitted_at DESC, r2.id DESC LIMIT 1)`;

type Opt = [value: string, label: string];
/** Urutan & label ringkas opsi instrumen Kemdiktisaintek (nilai = kode resmi). */
const CHOICE: Record<'f14' | 'f15' | 'f1101' | 'f5d' | 'f4', Opt[]> = {
  f14: [['1', 'Sangat relevan'], ['2', 'Relevan'], ['3', 'Cukup relevan'], ['4', 'Kurang relevan'], ['5', 'Tidak relevan']],
  f15: [['1', 'Setingkat lebih tinggi'], ['2', 'Tingkat yang sama'], ['3', 'Setingkat lebih rendah'], ['4', 'Tidak perlu pendidikan tinggi']],
  f1101: [['3', 'Perusahaan swasta'], ['1', 'Instansi pemerintah'], ['6', 'BUMN/BUMD'], ['2', 'Organisasi nirlaba'], ['7', 'Organisasi multilateral'], ['5', 'Lainnya']],
  f5d: [['1', 'Lokal/wilayah'], ['2', 'Nasional'], ['3', 'Multinasional/internasional']],
  f4: [
    ['f404', 'Internet/media sosial/job portal'],
    ['f411', 'Jejaring/relasi'],
    ['f405', 'Dihubungi perusahaan'],
    ['f413', 'Penempatan kerja/magang'],
    ['f414', 'Tempat kerja semasa kuliah'],
    ['f408', 'Info karier dari kampus'],
    ['f409', 'Kantor kemahasiswaan/alumni'],
    ['f403', 'Bursa/pameran kerja'],
    ['f402', 'Melamar tanpa info lowongan'],
    ['f401', 'Iklan koran/majalah/brosur'],
    ['f407', 'Agen tenaga kerja swasta'],
    ['f406', 'Kementerian Ketenagakerjaan'],
    ['f415', 'Lainnya'],
  ],
};
/** F17: [kompetensi, kode saat lulus, kode diperlukan]; skala 1 (sangat rendah) – 5 (sangat tinggi). */
const COMPETENCIES: [string, string, string][] = [
  ['Etika', 'f1761', 'f1762'],
  ['Keahlian bidang ilmu', 'f1763', 'f1764'],
  ['Bahasa Inggris', 'f1765', 'f1766'],
  ['Teknologi informasi', 'f1767', 'f1768'],
  ['Komunikasi', 'f1769', 'f1770'],
  ['Kerja sama tim', 'f1771', 'f1772'],
  ['Pengembangan diri', 'f1773', 'f1774'],
  ['Berpikir kritis', 'f1775', 'f1776'],
  ['Kreativitas', 'f1777', 'f1778'],
  ['Kewirausahaan', 'f1779', 'f1780'],
  ['Adaptasi', 'f1781', 'f1782'],
];
/** F21–F37: penekanan metode pembelajaran; nilai 1 = sangat besar … 5 = tidak ada. */
const METHODS: Opt[] = [
  ['f21', 'Perkuliahan'],
  ['f22', 'Demonstrasi'],
  ['f23', 'Partisipasi proyek riset'],
  ['f24', 'Magang/praktik kerja'],
  ['f25', 'Praktikum'],
  ['f26', 'Kerja lapangan'],
  ['f27', 'Diskusi'],
  ['f28', 'Responsi/tutorial'],
  ['f29', 'Seminar'],
  ['f30', 'Studio'],
  ['f31', 'Perancangan'],
  ['f32', 'Pengembangan produk/karya'],
  ['f33', 'Tugas akhir'],
  ['f34', 'Pelatihan bela negara'],
  ['f35', 'Pertukaran pelajar'],
  ['f36', 'Wirausaha'],
  ['f37', 'Pengabdian masyarakat'],
];
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Alumni yang sudah mengirim kuesioner di periode mana pun. */
const RESPONDED = Prisma.sql`EXISTS (SELECT 1 FROM tracer_responses r WHERE r.alumni_id = a.id AND r.submitted_at IS NOT NULL)`;

/**
 * Statistik tracer. Admin jurusan hanya melihat jurusan (prodi) dalam cakupannya, termasuk angka lamaran
 * dan perusahaan (dihitung dari lowongan yang menyasar prodinya dan lamaran alumninya).
 * Status pengisian alumni = status terbaik dari semua respons tracer-nya (selesai > sedang > belum).
 */
@Injectable()
export class StatsService {
  private cache = new Map<string, { at: number; data: unknown }>();

  constructor(private readonly prisma: PrismaService) {}

  private async cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
    const data = await fn();
    this.cache.set(key, { at: Date.now(), data });
    return data;
  }

  /** `user = null` untuk statistik publik: seluruh kampus. */
  async scope(user: AuthUser | null): Promise<Scope> {
    return this.scopeOf(user ? await scopedStudyProgramIds(this.prisma, user) : null);
  }

  private scopeOf(ids: bigint[] | null): Scope {
    if (ids === null) return { ids, key: 'all', sql: Prisma.empty, where: {}, programWhere: {}, jobSql: Prisma.empty };
    const inIds = ids.length ? Prisma.join(ids) : null;
    return {
      ids,
      key: ids.join(','),
      sql: inIds ? Prisma.sql`AND a.study_program_id IN (${inIds})` : Prisma.sql`AND 1 = 0`,
      where: { studyProgramId: { in: ids } },
      programWhere: { id: { in: ids } },
      jobSql: inIds
        ? Prisma.sql`AND (j.all_study_programs = 1 OR EXISTS (SELECT 1 FROM job_posting_study_programs jp WHERE jp.job_posting_id = j.id AND jp.study_program_id IN (${inIds})))`
        : Prisma.sql`AND 1 = 0`,
    };
  }

  private base(s: Scope, year: Year) {
    return Prisma.sql`a.deleted_at IS NULL ${s.sql} ${year === null ? Prisma.empty : Prisma.sql`AND a.graduation_year = ${year}`}`;
  }

  private async years(s: Scope) {
    const rows = await this.prisma.alumni.groupBy({ by: ['graduationYear'], where: { deletedAt: null, ...s.where }, orderBy: { graduationYear: 'desc' } });
    return rows.map((r) => r.graduationYear);
  }

  /** Tahun yang diminta tetapi tidak ada datanya jatuh ke "semua". */
  private async resolveYear(s: Scope, requested: Year) {
    const years = await this.years(s);
    return { years, year: requested !== null && years.includes(requested) ? requested : null };
  }

  private async totals(s: Scope, year: Year) {
    const base = this.base(s, year);
    const [[c], programs] = await Promise.all([
      this.prisma.$queryRaw<{ alumni: bigint; respondents: unknown }[]>(Prisma.sql`
        SELECT COUNT(*) AS alumni, SUM(${RESPONDED}) AS respondents FROM alumni a WHERE ${base}`),
      this.prisma.studyProgram.count({ where: { isActive: true, deletedAt: null, ...s.programWhere } }),
    ]);
    const alumni = n(c?.alumni);
    const respondents = n(c?.respondents);
    return { alumni, respondents, responseRate: rate(respondents, alumni), studyPrograms: programs };
  }

  private async outcomes(s: Scope, year: Year) {
    const base = this.base(s, year);
    const [[o], activity, salary] = await Promise.all([
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT COUNT(*) AS n,
               SUM(sn.current_activity IN ('bekerja', 'wiraswasta')) AS working,
               SUM(sn.current_activity <> 'belum_diketahui') AS known,
               SUM(sn.counts_for_iku1) AS iku,
               AVG(sn.waiting_months) AS avg_wait, COUNT(sn.waiting_months) AS wait_known,
               SUM(sn.waiting_months < 3) AS w0, SUM(sn.waiting_months BETWEEN 3 AND 5) AS w1,
               SUM(sn.waiting_months BETWEEN 6 AND 11) AS w2, SUM(sn.waiting_months >= 12) AS w3,
               SUM(sn.meets_salary_threshold) AS salary_ok, COUNT(sn.meets_salary_threshold) AS salary_known
        FROM alumni_iku_snapshots sn JOIN alumni a ON a.id = sn.alumni_id
        WHERE ${base} AND ${RESPONDED}`),
      this.prisma.$queryRaw<{ k: string; c: bigint }[]>(Prisma.sql`
        SELECT sn.current_activity AS k, COUNT(*) AS c
        FROM alumni_iku_snapshots sn JOIN alumni a ON a.id = sn.alumni_id
        WHERE ${base} AND ${RESPONDED}
        GROUP BY sn.current_activity`),
      this.prisma.$queryRaw<{ label: string; c: bigint }[]>(Prisma.sql`
        SELECT sr.label, COUNT(x.alumni_id) AS c
        FROM salary_ranges sr
        LEFT JOIN (
          SELECT sn.alumni_id, sn.salary_range_id FROM alumni_iku_snapshots sn JOIN alumni a ON a.id = sn.alumni_id
          WHERE ${base} AND ${RESPONDED}
        ) x ON x.salary_range_id = sr.id
        GROUP BY sr.id, sr.label, sr.sort_order
        ORDER BY sr.sort_order, sr.min_amount`),
    ]);
    const byActivity = Object.fromEntries(activity.map((r) => [r.k, n(r.c)]));
    const respondents = n(o?.n);
    return {
      workingRate: rate(n(o?.working), n(o?.known)),
      ikuRate: rate(n(o?.iku), respondents),
      avgWaitingMonths: n(o?.wait_known) ? Math.round(n(o?.avg_wait) * 10) / 10 : null,
      salaryAboveThresholdRate: rate(n(o?.salary_ok), n(o?.salary_known)),
      activity: ['bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja', 'belum_diketahui'].map((key) => ({ key, count: byActivity[key] ?? 0 })),
      waiting: [
        { key: 'lt3', count: n(o?.w0) },
        { key: '3to5', count: n(o?.w1) },
        { key: '6to11', count: n(o?.w2) },
        { key: 'gte12', count: n(o?.w3) },
      ],
      salary: salary.map((r) => ({ label: r.label, count: n(r.c) })),
    };
  }

  /**
   * Rekap isian kuesioner tracer: relevansi bidang studi (F14), kesesuaian jenjang (F15), kompetensi
   * saat lulus vs diperlukan (F17), jenis & lingkup tempat kerja (F1101, F5D), cara mencari kerja (F4),
   * usaha melamar (F6, F7, F7A), dan penekanan metode pembelajaran (F21–F37).
   */
  private async questionnaire(s: Scope, year: Year) {
    const base = this.base(s, year);
    const from = Prisma.sql`FROM tracer_answers ta
      JOIN tracer_responses r ON r.id = ta.tracer_response_id
      JOIN alumni a ON a.id = r.alumni_id
      JOIN questions q ON q.id = ta.question_id`;
    const withOption = Prisma.sql`JOIN question_options qo ON qo.question_id = q.id AND JSON_CONTAINS(ta.value_options, JSON_QUOTE(CAST(qo.id AS CHAR)))`;
    const choiceCodes = [...Object.keys(CHOICE), ...METHODS.map(([c]) => c)];
    const competencyCodes = COMPETENCIES.flatMap(([, a, b]) => [a, b]);

    const [choices, answered, competencyRows, numbers] = await Promise.all([
      this.prisma.$queryRaw<{ code: string; v: string; c: bigint }[]>(Prisma.sql`
        SELECT q.code, qo.value AS v, COUNT(DISTINCT r.id) AS c ${from} ${withOption}
        WHERE ${base} AND ${LATEST_RESPONSE} AND q.code IN (${Prisma.join(choiceCodes)})
        GROUP BY q.code, qo.value`),
      // Penyebut pertanyaan "boleh lebih dari satu jawaban": responden yang menjawab, bukan jumlah centang.
      this.prisma.$queryRaw<{ code: string; c: bigint }[]>(Prisma.sql`
        SELECT q.code, COUNT(DISTINCT r.id) AS c ${from}
        WHERE ${base} AND ${LATEST_RESPONSE} AND q.code = 'f4' AND JSON_LENGTH(ta.value_options) > 0
        GROUP BY q.code`),
      this.prisma.$queryRaw<{ rid: bigint; code: string; v: string }[]>(Prisma.sql`
        SELECT r.id AS rid, q.code, qo.value AS v ${from} ${withOption}
        WHERE ${base} AND ${LATEST_RESPONSE} AND q.code IN (${Prisma.join(competencyCodes)})`),
      this.prisma.$queryRaw<{ code: string; avg: unknown; c: bigint }[]>(Prisma.sql`
        SELECT q.code, AVG(ta.value_number) AS avg, COUNT(ta.value_number) AS c ${from}
        WHERE ${base} AND ${LATEST_RESPONSE} AND q.code IN ('f6', 'f7', 'f7a') AND ta.value_number IS NOT NULL
        GROUP BY q.code`),
    ]);

    const count = new Map(choices.map((r) => [`${r.code}:${r.v}`, n(r.c)]));
    const dist = (code: keyof typeof CHOICE) => CHOICE[code].map(([v, label]) => ({ key: v, label, count: count.get(`${code}:${v}`) ?? 0 }));

    // Per respons: nilai saat lulus & diperlukan, supaya selisih dihitung dari pasangan jawaban yang sama.
    const byResponse = new Map<string, Map<string, number>>();
    for (const r of competencyRows) {
      const key = r.rid.toString();
      if (!byResponse.has(key)) byResponse.set(key, new Map());
      byResponse.get(key)!.set(r.code, Number(r.v));
    }
    const competencies = COMPETENCIES.map(([name, codeA, codeB]) => {
      let sumA = 0, nA = 0, sumB = 0, nB = 0, pairs = 0, below = 0;
      for (const m of byResponse.values()) {
        const a = m.get(codeA);
        const b = m.get(codeB);
        if (a !== undefined) { sumA += a; nA++; }
        if (b !== undefined) { sumB += b; nB++; }
        if (a !== undefined && b !== undefined) {
          pairs++;
          if (a < b) below++;
        }
      }
      return {
        key: codeA,
        name,
        atGraduation: nA ? round1(sumA / nA) : null,
        required: nB ? round1(sumB / nB) : null,
        respondents: pairs,
        /** % responden yang kompetensinya saat lulus di bawah yang diperlukan pekerjaan. */
        belowRequiredRate: rate(below, pairs),
      };
    });

    const learning = METHODS.map(([code, label]) => {
      const counts = [1, 2, 3, 4, 5].map((v) => count.get(`${code}:${v}`) ?? 0);
      const total = counts.reduce((t, c) => t + c, 0);
      // Nilai 1 = sangat besar … 5 = tidak ada → skor 5 … 1 supaya batang lebih panjang = penekanan lebih besar.
      const score = total ? counts.reduce((t, c, i) => t + c * (5 - i), 0) / total : null;
      return { key: code, label, score: score === null ? null : round1(score), respondents: total };
    })
      .filter((m) => m.respondents > 0)
      .sort((x, y) => (y.score ?? 0) - (x.score ?? 0));

    const num = Object.fromEntries(numbers.map((r) => [r.code, { avg: round1(n(r.avg)), n: n(r.c) }]));
    const jobSearchAnswered = n(answered.find((r) => r.code === 'f4')?.c);

    return {
      relevance: dist('f14'),
      educationLevel: dist('f15'),
      competencies,
      employerType: dist('f1101'),
      workScope: dist('f5d'),
      jobSearch: { answered: jobSearchAnswered, items: dist('f4').filter((x) => x.count > 0).sort((x, y) => y.count - x.count) },
      applications: {
        sent: num.f6?.avg ?? null,
        responded: num.f7?.avg ?? null,
        interviewed: num.f7a?.avg ?? null,
        respondents: num.f6?.n ?? 0,
      },
      learning,
    };
  }

  private async companies(s: Scope, year: Year) {
    const base = this.base(s, year);
    const [[jobs], [applied], registered, industries] = await Promise.all([
      this.prisma.$queryRaw<{ jobs: bigint; companies: bigint }[]>(Prisma.sql`
        SELECT COUNT(*) AS jobs, COUNT(DISTINCT j.company_id) AS companies
        FROM job_postings j JOIN companies c ON c.id = j.company_id AND c.deleted_at IS NULL AND c.status = 'approved'
        WHERE j.deleted_at IS NULL AND j.status = 'published' AND j.deadline >= CURDATE() ${s.jobSql}`),
      this.prisma.$queryRaw<{ companies: bigint; hiring: bigint }[]>(Prisma.sql`
        SELECT COUNT(DISTINCT j.company_id) AS companies, COUNT(DISTINCT CASE WHEN ja.status = 'hired' THEN j.company_id END) AS hiring
        FROM job_applications ja JOIN job_postings j ON j.id = ja.job_posting_id JOIN alumni a ON a.id = ja.alumni_id
        WHERE ${base}`),
      // Perusahaan tidak terikat prodi: jumlah pendaftar hanya untuk admin universitas & super admin.
      s.ids === null ? this.prisma.company.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }) : null,
      s.ids === null
        ? this.prisma.company.groupBy({ by: ['industry'], where: { deletedAt: null, status: 'approved', industry: { not: null } }, _count: { _all: true }, orderBy: { _count: { industry: 'desc' } }, take: 5 })
        : null,
    ]);
    const byStatus = registered ? Object.fromEntries(registered.map((r) => [r.status, r._count._all])) : null;
    return {
      registered: byStatus && {
        approved: byStatus.approved ?? 0,
        pending: byStatus.pending ?? 0,
        rejected: byStatus.rejected ?? 0,
        suspended: byStatus.suspended ?? 0,
        draft: byStatus.draft ?? 0,
      },
      topIndustries: industries?.map((r) => ({ industry: r.industry as string, count: r._count._all })) ?? null,
      openJobs: n(jobs?.jobs),
      withOpenJobs: n(jobs?.companies),
      withApplicants: n(applied?.companies),
      hiring: n(applied?.hiring),
    };
  }

  private async applications(s: Scope, year: Year) {
    const rows = await this.prisma.$queryRaw<{ k: string; c: bigint }[]>(Prisma.sql`
      SELECT ja.status AS k, COUNT(*) AS c FROM job_applications ja JOIN alumni a ON a.id = ja.alumni_id
      WHERE ${this.base(s, year)} GROUP BY ja.status`);
    const by = Object.fromEntries(rows.map((r) => [r.k, n(r.c)]));
    const funnel = ['applied', 'reviewed', 'interview', 'hired', 'rejected', 'withdrawn'].map((key) => ({ key, count: by[key] ?? 0 }));
    return { total: funnel.reduce((t, f) => t + f.count, 0), byStatus: funnel };
  }

  private async trend(s: Scope) {
    const rows = await this.prisma.$queryRaw<{ y: number; alumni: bigint; respondents: unknown }[]>(Prisma.sql`
      SELECT a.graduation_year AS y, COUNT(*) AS alumni, SUM(${RESPONDED}) AS respondents
      FROM alumni a WHERE ${this.base(s, null)}
      GROUP BY a.graduation_year ORDER BY a.graduation_year`);
    return rows.map((r) => ({ year: n(r.y), alumni: n(r.alumni), respondents: n(r.respondents) }));
  }

  private async programOutcomes(s: Scope, year: Year) {
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      SELECT p.level, p.name, COUNT(a.id) AS alumni, SUM(${RESPONDED}) AS respondents,
             SUM(${RESPONDED} AND sn.current_activity IN ('bekerja', 'wiraswasta')) AS working,
             SUM(${RESPONDED} AND sn.current_activity <> 'belum_diketahui') AS known,
             SUM(${RESPONDED} AND sn.counts_for_iku1 = 1) AS iku,
             AVG(CASE WHEN ${RESPONDED} THEN sn.waiting_months END) AS avg_wait
      FROM alumni a JOIN study_programs p ON p.id = a.study_program_id
      LEFT JOIN alumni_iku_snapshots sn ON sn.alumni_id = a.id
      WHERE ${this.base(s, year)}
      GROUP BY p.id, p.level, p.name ORDER BY p.level, p.name`);
    return rows.map((r) => {
      const respondents = n(r.respondents);
      return {
        level: String(r.level),
        name: String(r.name),
        alumni: n(r.alumni),
        respondents,
        responseRate: rate(respondents, n(r.alumni)),
        workingRate: rate(n(r.working), n(r.known)),
        ikuRate: rate(n(r.iku), respondents),
        avgWaitingMonths: r.avg_wait === null ? null : Math.round(n(r.avg_wait) * 10) / 10,
      };
    });
  }

  async progress(s: Scope, requested: Year) {
    return this.cached(`progress:${s.key}:${requested ?? 'semua'}`, async () => {
      const { years, year } = await this.resolveYear(s, requested);
      const rows = await this.prisma.$queryRaw<{ name: string; level: string; total: bigint; selesai: unknown; sedang: unknown }[]>(Prisma.sql`
        SELECT p.name, p.level, COUNT(*) AS total, SUM(x.best = 2) AS selesai, SUM(x.best = 1) AS sedang
        FROM (
          SELECT a.id, a.study_program_id,
                 COALESCE(MAX(CASE r.status WHEN 'selesai' THEN 2 WHEN 'sedang_mengisi' THEN 1 ELSE 0 END), 0) AS best
          FROM alumni a LEFT JOIN tracer_responses r ON r.alumni_id = a.id
          WHERE ${this.base(s, year)}
          GROUP BY a.id, a.study_program_id
        ) x
        JOIN study_programs p ON p.id = x.study_program_id
        GROUP BY p.id, p.name, p.level
        ORDER BY p.level, p.name`);
      const programs = rows.map((r) => {
        const total = n(r.total);
        const selesai = n(r.selesai);
        const sedang = n(r.sedang);
        return { name: r.name, level: r.level, total, selesai, sedang, belum: total - selesai - sedang };
      });
      const sum = (k: 'total' | 'selesai' | 'sedang' | 'belum') => programs.reduce((t, p) => t + p[k], 0);
      return { year, years, total: sum('total'), selesai: sum('selesai'), sedang: sum('sedang'), belum: sum('belum'), programs };
    });
  }

  /** Dasbor admin: semua angka mengikuti cakupan admin dan filter tahun lulus. */
  async dashboard(user: AuthUser, requested: Year, programId: bigint | null = null) {
    const s = await this.scope(user);
    // Filter prodi hanya untuk cakupan seluruh kampus; admin jurusan sudah dibatasi cakupannya sendiri.
    const program =
      programId !== null && s.ids === null
        ? await this.prisma.studyProgram.findFirst({ where: { id: programId, deletedAt: null }, select: { id: true, level: true, name: true } })
        : null;
    // Angka utama, ringkasan, dan hasil kuesioner mengikuti filter prodi; tab mitra & per prodi tetap seluruh cakupan.
    const f = program ? this.scopeOf([program.id]) : s;
    return this.cached(`dashboard:${s.key}:${program?.id ?? '-'}:${requested ?? 'semua'}`, async () => {
      const { years, year } = await this.resolveYear(f, requested);
      const [totals, outcomes, companies, applications, trend, programs, progress, questionnaire] = await Promise.all([
        this.totals(f, year),
        this.outcomes(f, year),
        this.companies(s, year),
        this.applications(s, year),
        this.trend(f),
        this.programOutcomes(s, year),
        this.progress(s, year),
        this.questionnaire(f, year),
      ]);
      return {
        scope: s.ids === null ? 'semua' : 'terbatas',
        program: program && { id: program.id.toString(), level: program.level, name: program.name },
        year,
        years,
        totals,
        outcomes,
        companies,
        applications,
        trend,
        programs,
        progress,
        questionnaire,
      };
    });
  }

  /**
   * Peluang untuk alumni di halaman publik: lowongan yang masih dibuka (opsional untuk satu prodi,
   * termasuk lowongan "semua prodi") dan seminar tayang yang belum dimulai.
   */
  async publicOpportunities(programId: bigint | null) {
    return this.cached(`public-opps:${programId ?? '-'}`, async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      // Alumni (bukan jumlah lamaran/undangan): satu alumni dihitung sekali; ikut filter prodi alumninya.
      const alumniFilter = Prisma.sql`a.deleted_at IS NULL ${programId !== null ? Prisma.sql`AND a.study_program_id = ${programId}` : Prisma.empty}`;
      const [openJobs, upcomingSeminars, [applied], [invited]] = await Promise.all([
        this.prisma.jobPosting.count({
          where: {
            deletedAt: null,
            status: 'published',
            deadline: { gte: today },
            company: { deletedAt: null, status: 'approved' },
            ...(programId !== null ? { OR: [{ allStudyPrograms: true }, { studyPrograms: { some: { studyProgramId: programId } } }] } : {}),
          },
        }),
        this.prisma.seminar.count({ where: { deletedAt: null, status: 'published', startsAt: { gt: new Date() } } }),
        this.prisma.$queryRaw<{ c: bigint }[]>(Prisma.sql`
          SELECT COUNT(DISTINCT ja.alumni_id) AS c FROM job_applications ja JOIN alumni a ON a.id = ja.alumni_id WHERE ${alumniFilter}`),
        this.prisma.$queryRaw<{ c: bigint }[]>(Prisma.sql`
          SELECT COUNT(DISTINCT ji.alumni_id) AS c FROM job_invitations ji JOIN alumni a ON a.id = ji.alumni_id WHERE ${alumniFilter}`),
      ]);
      return { openJobs, upcomingSeminars, alumniApplied: n(applied?.c), alumniInvited: n(invited?.c) };
    });
  }

  /** Statistik publik: hanya agregat seluruh kampus, tanpa data pribadi. */
  async publicStats(requested: Year) {
    const s = await this.scope(null);
    return this.cached(`public:${requested ?? 'semua'}`, async () => {
      const { years, year } = await this.resolveYear(s, requested);
      const [totals, companies, progress] = await Promise.all([
        this.totals(s, year),
        this.prisma.company.count({ where: { deletedAt: null, status: 'approved' } }),
        this.progress(s, year),
      ]);
      return {
        year,
        years,
        alumni: totals.alumni,
        respondents: totals.respondents,
        responseRate: totals.responseRate,
        studyPrograms: totals.studyPrograms,
        partnerCompanies: companies,
        progress,
      };
    });
  }
}

@Controller('admin/stats')
@Roles('admin_tracer', 'super_admin')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: AuthUser, @Query() q: DashboardQuery) {
    return this.stats.dashboard(user, parseYear(q), q.prodi ? BigInt(q.prodi) : null);
  }

  @Get('progress')
  async progress(@CurrentUser() user: AuthUser, @Query() q: YearQuery) {
    return this.stats.progress(await this.stats.scope(user), parseYear(q));
  }
}

@Controller('public/stats')
@Public()
export class PublicStatsController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  get(@Query() q: YearQuery) {
    return this.stats.publicStats(parseYear(q));
  }

  @Get('peluang')
  opportunities(@Query() q: ProgramQuery) {
    return this.stats.publicOpportunities(q.prodi ? BigInt(q.prodi) : null);
  }
}

@Module({ controllers: [StatsController, PublicStatsController], providers: [StatsService] })
export class StatsModule {}
