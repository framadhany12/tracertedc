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

type Year = number | null; // null = semua tahun
type Scope = { ids: bigint[] | null; key: string; sql: Prisma.Sql; where: object; programWhere: object; jobSql: Prisma.Sql };

const TTL_MS = 60_000;
const n = (v: unknown) => Number(v ?? 0);
const rate = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : null);
const parseYear = (q: YearQuery): Year => {
  const v = q.tahun ?? q.year;
  return v && v !== 'semua' ? Number(v) : null;
};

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
    const ids = user ? await scopedStudyProgramIds(this.prisma, user) : null;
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
               SUM(sn.field_relevance = 'tinggi') AS rel_tinggi, SUM(sn.field_relevance = 'sedang') AS rel_sedang,
               SUM(sn.field_relevance = 'rendah') AS rel_rendah,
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
      relevance: [
        { key: 'tinggi', count: n(o?.rel_tinggi) },
        { key: 'sedang', count: n(o?.rel_sedang) },
        { key: 'rendah', count: n(o?.rel_rendah) },
      ],
      salary: salary.map((r) => ({ label: r.label, count: n(r.c) })),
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
  async dashboard(user: AuthUser, requested: Year) {
    const s = await this.scope(user);
    return this.cached(`dashboard:${s.key}:${requested ?? 'semua'}`, async () => {
      const { years, year } = await this.resolveYear(s, requested);
      const [totals, outcomes, companies, applications, trend, programs, progress] = await Promise.all([
        this.totals(s, year),
        this.outcomes(s, year),
        this.companies(s, year),
        this.applications(s, year),
        this.trend(s),
        this.programOutcomes(s, year),
        this.progress(s, year),
      ]);
      return { scope: s.ids === null ? 'semua' : 'terbatas', year, years, totals, outcomes, companies, applications, trend, programs, progress };
    });
  }

  /** Statistik publik: hanya agregat seluruh kampus, tanpa data pribadi. */
  async publicStats(requested: Year) {
    const s = await this.scope(null);
    return this.cached(`public:${requested ?? 'semua'}`, async () => {
      const { years, year } = await this.resolveYear(s, requested);
      const [totals, outcomes, companies, progress] = await Promise.all([
        this.totals(s, year),
        this.outcomes(s, year),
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
        workingRate: outcomes.workingRate,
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
  dashboard(@CurrentUser() user: AuthUser, @Query() q: YearQuery) {
    return this.stats.dashboard(user, parseYear(q));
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
}

@Module({ controllers: [StatsController, PublicStatsController], providers: [StatsService] })
export class StatsModule {}
