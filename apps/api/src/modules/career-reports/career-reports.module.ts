import { Controller, Get, Injectable, Module, Param, Query, Res } from '@nestjs/common';
import { IkuActivity, Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsInt, IsOptional, IsString, MaxLength, Min, ValidateBy } from 'class-validator';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { buildAlumniPdf, buildTablePdf, PdfAchievement, PdfAlumni, PdfCareer, PdfMeta } from './career-pdf';

/**
 * Laman admin jurusan/prodi: data karier alumni (+ ekspor PDF), lowongan yang relevan dengan prodinya,
 * dan seminar. Semua dibatasi cakupan admin lewat scopedStudyProgramIds (universitas = semua).
 */

const ACTIVITY_LABEL: Record<IkuActivity, string> = {
  bekerja: 'Bekerja',
  wiraswasta: 'Wiraswasta',
  studi_lanjut: 'Studi lanjut',
  mencari_kerja: 'Mencari kerja',
  belum_diketahui: 'Belum diketahui',
};
const TRACER_LABEL: Record<string, string> = { belum_mengisi: 'Belum mengisi', sedang_mengisi: 'Sedang mengisi', selesai: 'Selesai' };
const APPLICATION_LABEL: Record<string, string> = {
  applied: 'Terkirim',
  reviewed: 'Ditinjau',
  interview: 'Wawancara',
  hired: 'Diterima',
  rejected: 'Tidak dilanjutkan',
  withdrawn: 'Ditarik',
};
type ExportFormat = 'xlsx' | 'pdf';
/** Nilai diawali =,+,-,@ dinetralkan agar tidak dibaca sebagai rumus oleh Excel. */
const safeCell = (v: string | null | undefined) => (v && /^[=+\-@]/.test(v) ? `'${v}` : v ?? '');
const fmtDay = (d: Date) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d);

class ExportQuery {
  @IsIn(['xlsx', 'pdf'], { message: 'Format harus xlsx atau pdf.' }) format: ExportFormat;
  @IsOptional() @Transform(({ value }) => (/^\d+$/.test(String(value)) ? BigInt(value) : value)) @ValidateBy({ name: 'isId', validator: { validate: (v: unknown) => typeof v === 'bigint', defaultMessage: () => 'ID tidak valid.' } })
  id?: bigint;
}

const PAGE_SIZE = 25;
/** Batas ekspor sekaligus supaya PDF tetap wajar ukurannya dan server tidak terbebani. */
const PDF_LIMIT = 200;

const toBigIntArray = ({ value }: { value: unknown }) => {
  const arr = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  // Nilai bukan angka dibiarkan apa adanya supaya validator menolaknya (400), bukan diam-diam mengekspor semua alumni.
  return arr.map((v) => (/^\d+$/.test(String(v).trim()) ? BigInt(String(v).trim()) : v));
};

class AlumniCareerQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(({ value }) => (/^\d+$/.test(String(value)) ? BigInt(value) : undefined)) studyProgramId?: bigint;
  @IsOptional() @Type(() => Number) @IsInt() graduationYear?: number;
  @IsOptional() @IsEnum(IkuActivity) activity?: IkuActivity;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

class PdfQuery extends AlumniCareerQuery {
  /** Ekspor alumni terpilih; kosong = semua hasil filter (maks. 200). */
  @IsOptional()
  @Transform(toBigIntArray)
  @IsArray()
  @ArrayMaxSize(PDF_LIMIT, { message: `Maksimal ${PDF_LIMIT} alumni per ekspor.` })
  @ValidateBy({
    name: 'isIdList',
    validator: { validate: (v: unknown) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'bigint'), defaultMessage: () => 'Daftar alumni tidak valid.' },
  })
  ids?: bigint[];
}

const careerSelect = {
  activityType: true,
  employmentType: true,
  organizationName: true,
  position: true,
  organizationLevel: true,
  fieldRelevance: true,
  province: true,
  startDate: true,
  endDate: true,
  isCurrent: true,
} satisfies Prisma.CareerEntrySelect;

const profileInclude = {
  studyProgram: { select: { name: true, level: true, department: { select: { name: true } } } },
  ikuSnapshot: { select: { currentActivity: true, waitingMonths: true } },
  careerEntries: { where: { isCurrent: true, deletedAt: null }, take: 1, select: careerSelect },
  documents: { where: { type: 'cv' }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }], take: 1, select: { id: true } },
  certifications: { orderBy: [{ category: 'asc' }, { issuedAt: 'desc' }] },
  skills: { include: { skill: { select: { name: true } } } },
  tracerResponses: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
} satisfies Prisma.AlumniInclude;

/** Ekspor PDF memuat seluruh riwayat karier (terbaru dulu), bukan hanya pekerjaan saat ini. */
const pdfInclude = {
  ...profileInclude,
  careerEntries: { where: { deletedAt: null }, orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }], select: careerSelect },
} satisfies Prisma.AlumniInclude;

type ProfileRow = Prisma.AlumniGetPayload<{ include: typeof profileInclude }>;

@Injectable()
export class CareerReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Filter alumni dalam cakupan; prodi di luar cakupan diabaikan (tidak bocor). */
  private async alumniWhere(user: AuthUser, f: AlumniCareerQuery): Promise<Prisma.AlumniWhereInput> {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const programFilter =
      f.studyProgramId !== undefined ? (scope && !scope.includes(f.studyProgramId) ? { in: [] as bigint[] } : f.studyProgramId) : scope ? { in: scope } : undefined;
    const q = f.q?.trim();
    return {
      deletedAt: null,
      studyProgramId: programFilter,
      graduationYear: f.graduationYear,
      ...(q ? { OR: [{ name: { contains: q } }, { nim: { contains: q } }] } : {}),
      ...(f.activity
        ? f.activity === 'belum_diketahui'
          ? { OR: [{ ikuSnapshot: null }, { ikuSnapshot: { currentActivity: 'belum_diketahui' } }] }
          : { ikuSnapshot: { currentActivity: f.activity } }
        : {}),
    };
  }

  private activityOf(a: { ikuSnapshot: { currentActivity: IkuActivity } | null; careerEntries: { activityType: string; isCurrent: boolean }[] }): IkuActivity {
    return a.ikuSnapshot?.currentActivity ?? (a.careerEntries.find((c) => c.isCurrent)?.activityType as IkuActivity | undefined) ?? 'belum_diketahui';
  }

  private currentJob(a: ProfileRow) {
    const c = a.careerEntries.find((e) => e.isCurrent);
    if (!c) return null;
    return [c.position, c.organizationName].filter(Boolean).join(' · ') || null;
  }

  /** Program studi dalam cakupan, untuk pilihan filter. */
  async programs(user: AuthUser) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    return this.prisma.studyProgram.findMany({
      where: { deletedAt: null, ...(scope ? { id: { in: scope } } : {}) },
      select: { id: true, name: true, level: true, department: { select: { name: true } } },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });
  }

  async list(user: AuthUser, f: AlumniCareerQuery) {
    const where = await this.alumniWhere(user, f);
    const page = f.page ?? 1;
    const [total, rows, byActivity] = await Promise.all([
      this.prisma.alumni.count({ where }),
      this.prisma.alumni.findMany({
        where,
        include: {
          ...profileInclude,
          certifications: { select: { category: true } },
          skills: false,
        },
        orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      // Ringkasan status untuk seluruh hasil filter (tanpa filter status itu sendiri).
      this.prisma.alumni.findMany({ where: { ...(await this.alumniWhere(user, { ...f, activity: undefined })) }, select: { ikuSnapshot: { select: { currentActivity: true } } } }),
    ]);
    const summary: Record<string, number> = {};
    for (const r of byActivity) {
      const k = r.ikuSnapshot?.currentActivity ?? 'belum_diketahui';
      summary[k] = (summary[k] ?? 0) + 1;
    }
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      summary,
      items: rows.map((a) => {
        const counts = { sertifikasi: 0, pelatihan: 0, seminar: 0, organisasi: 0 };
        a.certifications.forEach((c) => (counts[c.category] += 1));
        const activity = this.activityOf(a);
        return {
          id: a.id,
          nim: a.nim,
          name: a.name,
          email: a.email,
          phone: a.phone,
          graduationYear: a.graduationYear,
          studyProgram: a.studyProgram,
          activity,
          activityLabel: ACTIVITY_LABEL[activity],
          currentJob: this.currentJob(a as unknown as ProfileRow),
          waitingMonths: a.ikuSnapshot?.waitingMonths ?? null,
          tracerStatus: a.tracerResponses[0]?.status ?? null,
          hasCv: a.documents.length > 0,
          counts,
        };
      }),
    };
  }

  /** URL bertanda tangan untuk CV utama; dicek cakupannya lebih dulu. */
  async cvUrl(user: AuthUser, alumniId: bigint) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const a = await this.prisma.alumni.findFirst({
      where: { id: alumniId, deletedAt: null, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      include: { documents: { where: { type: 'cv' }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }], take: 1 } },
    });
    if (!a) throw notFound('Alumni');
    const cv = a.documents[0];
    if (!cv) throw notFound('CV');
    return { url: this.storage.signedUrl(cv.filePath, `CV-${a.nim}${cv.filePath.slice(cv.filePath.lastIndexOf('.'))}`) };
  }

  private toPdf(a: ProfileRow): PdfAlumni {
    const activity = this.activityOf(a);
    const web = process.env.WEB_URL ?? '';
    return {
      name: a.name,
      nim: a.nim,
      programLabel: `${a.studyProgram.level} ${a.studyProgram.name}`,
      departmentName: a.studyProgram.department?.name ?? null,
      graduationYear: a.graduationYear,
      gpa: a.gpa ? Number(a.gpa).toFixed(2) : null,
      email: a.email,
      phone: a.phone,
      city: a.city,
      province: a.province,
      headline: a.headline,
      summary: a.summary,
      activityKey: activity,
      activityLabel: ACTIVITY_LABEL[activity],
      currentJob: this.currentJob(a),
      waitingMonths: a.ikuSnapshot?.waitingMonths ?? null,
      tracerStatus: a.tracerResponses[0] ? TRACER_LABEL[a.tracerResponses[0].status] ?? null : null,
      skills: a.skills.map((s) => s.skill.name),
      // Tautan ke aplikasi, bukan ke berkas langsung: berkas CV privat dan URL bertanda tangan cepat kedaluwarsa.
      cvUrl: a.documents.length ? `${web}/admin/karier-alumni/${a.id}/cv` : null,
      careers: a.careerEntries.map(
        (c): PdfCareer => ({
          activityType: c.activityType,
          employmentType: c.employmentType,
          organizationName: c.organizationName,
          position: c.position,
          organizationLevel: c.organizationLevel,
          fieldRelevance: c.fieldRelevance,
          province: c.province,
          startDate: c.startDate,
          endDate: c.endDate,
          isCurrent: c.isCurrent,
        }),
      ),
      achievements: a.certifications.map(
        (c): PdfAchievement => ({ category: c.category, name: c.name, issuer: c.issuer, role: c.role, issuedAt: c.issuedAt, expiresAt: c.expiresAt, credentialUrl: c.credentialUrl }),
      ),
    };
  }

  private async scopeTitle(user: AuthUser, rows: ProfileRow[]) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (!scope) return 'Semua jurusan & program studi';
    const programs = await this.prisma.studyProgram.findMany({ where: { id: { in: scope } }, select: { name: true, level: true, department: { select: { name: true } } } });
    const departments = [...new Set(programs.map((p) => p.department?.name).filter(Boolean))];
    const progText = programs.map((p) => `${p.level} ${p.name}`).join(', ');
    if (departments.length === 1) return `Jurusan ${departments[0]} — ${progText}`;
    void rows;
    return `Program studi: ${progText}`;
  }

  async pdf(user: AuthUser, f: PdfQuery, meta: RequestMeta) {
    const where = await this.alumniWhere(user, f);
    const rows = await this.prisma.alumni.findMany({
      where: { ...where, ...(f.ids?.length ? { id: { in: f.ids } } : {}) },
      include: pdfInclude,
      orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }],
      take: PDF_LIMIT,
    });
    if (!rows.length) throw notFound('Alumni');
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true } });
    const institution = String(await this.settings.get('institution.name', 'Politeknik TEDC'));
    const buffer = await buildAlumniPdf(rows.map((r) => this.toPdf(r)), {
      campusName: institution.replace(/^Tracer Study\s+/i, '') || 'Politeknik TEDC',
      scopeTitle: await this.scopeTitle(user, rows),
      generatedBy: actor.name,
      generatedAt: new Date(),
    });
    // Ekspor data pribadi selalu dicatat.
    await this.audit.log({ userId: user.id, action: 'alumni.export_pdf', subjectType: 'alumni', newValues: { count: rows.length, ids: rows.slice(0, 50).map((r) => r.id.toString()) }, meta });
    const slug = rows.length === 1 ? `profil-${rows[0]!.nim}` : `rekap-alumni-${rows.length}`;
    return { buffer, filename: `${slug}.pdf` };
  }

  private visibleJobsWhere(scope: bigint[] | null): Prisma.JobPostingWhereInput {
    return {
      deletedAt: null,
      status: { in: ['published', 'closed'] },
      company: { deletedAt: null },
      ...(scope ? { OR: [{ allStudyPrograms: true }, { studyPrograms: { some: { studyProgramId: { in: scope } } } }] } : {}),
    };
  }

  private async pdfMeta(user: AuthUser): Promise<PdfMeta> {
    const actor = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true } });
    const institution = String(await this.settings.get('institution.name', 'Politeknik TEDC'));
    return {
      campusName: institution.replace(/^Tracer Study\s+/i, '') || 'Politeknik TEDC',
      scopeTitle: await this.scopeTitle(user, []),
      generatedBy: actor.name,
      generatedAt: new Date(),
    };
  }

  /** Pelamar dari alumni prodi dalam cakupan; satu lowongan atau semua lowongan yang relevan. */
  private async applicantGroups(user: AuthUser, jobId?: bigint) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const jobs = await this.prisma.jobPosting.findMany({
      where: { ...this.visibleJobsWhere(scope), ...(jobId ? { id: jobId } : {}) },
      select: { id: true, title: true, deadline: true, company: { select: { name: true } } },
      orderBy: [{ deadline: 'desc' }],
    });
    if (jobId && !jobs.length) throw notFound('Lowongan');
    const apps = await this.prisma.jobApplication.findMany({
      where: { jobPostingId: { in: jobs.map((j) => j.id) }, ...(scope ? { alumni: { studyProgramId: { in: scope } } } : {}) },
      select: {
        jobPostingId: true,
        status: true,
        createdAt: true,
        alumni: { select: { nim: true, name: true, email: true, phone: true, graduationYear: true, studyProgram: { select: { name: true, level: true } } } },
      },
      orderBy: [{ createdAt: 'asc' }],
    });
    return jobs.map((j) => ({ job: j, applications: apps.filter((a) => a.jobPostingId === j.id) }));
  }

  /** Peserta seminar yang merupakan alumni prodi dalam cakupan (dicocokkan lewat email akun/data alumni). */
  private async participantGroups(user: AuthUser, seminarId?: bigint) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const seminars = await this.prisma.seminar.findMany({
      where: { deletedAt: null, status: 'published', ...(seminarId ? { id: seminarId } : {}) },
      select: { id: true, title: true, startsAt: true, company: { select: { name: true } } },
      orderBy: { startsAt: 'desc' },
    });
    if (seminarId && !seminars.length) throw notFound('Seminar');
    const alumni = await this.prisma.alumni.findMany({
      where: { deletedAt: null, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      select: { nim: true, name: true, email: true, phone: true, graduationYear: true, studyProgram: { select: { name: true, level: true } }, user: { select: { email: true } } },
    });
    const byEmail = new Map<string, (typeof alumni)[number]>();
    for (const a of alumni) for (const e of [a.email, a.user?.email]) if (e) byEmail.set(e.toLowerCase(), a);
    const regs = byEmail.size
      ? await this.prisma.seminarRegistration.findMany({
          where: { seminarId: { in: seminars.map((s) => s.id) }, email: { in: [...byEmail.keys()] } },
          select: { seminarId: true, email: true, phone: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return seminars.map((s) => ({
      seminar: s,
      participants: regs.filter((r) => r.seminarId === s.id).map((r) => ({ ...r, alumni: byEmail.get(r.email.toLowerCase())! })),
    }));
  }

  private xlsx(sheetName: string, columns: { header: string; key: string; width: number }[], rows: Record<string, unknown>[]) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Tracer Study Politeknik TEDC';
    const sheet = wb.addWorksheet(sheetName);
    sheet.columns = columns;
    rows.forEach((r) => sheet.addRow(r));
    const head = sheet.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEA580C' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    return wb.xlsx.writeBuffer().then((b) => Buffer.from(b));
  }

  async exportApplicants(user: AuthUser, jobId: bigint | undefined, format: ExportFormat, meta: RequestMeta) {
    const groups = await this.applicantGroups(user, jobId);
    const count = groups.reduce((t, g) => t + g.applications.length, 0);
    const prodi = (a: { studyProgram: { level: string; name: string } }) => `${a.studyProgram.level} ${a.studyProgram.name}`;
    let buffer: Buffer;
    if (format === 'xlsx') {
      buffer = await this.xlsx(
        'Pelamar',
        [
          { header: 'Lowongan', key: 'job', width: 32 },
          { header: 'Perusahaan', key: 'company', width: 28 },
          { header: 'NIM', key: 'nim', width: 16 },
          { header: 'Nama', key: 'name', width: 28 },
          { header: 'Program studi', key: 'prodi', width: 30 },
          { header: 'Tahun lulus', key: 'grad', width: 12 },
          { header: 'Email', key: 'email', width: 30 },
          { header: 'No. HP', key: 'phone', width: 18 },
          { header: 'Status lamaran', key: 'status', width: 18 },
          { header: 'Tanggal melamar', key: 'date', width: 18 },
        ],
        groups.flatMap((g) =>
          g.applications.map((a) => ({
            job: g.job.title,
            company: g.job.company.name,
            nim: safeCell(a.alumni.nim),
            name: safeCell(a.alumni.name),
            prodi: prodi(a.alumni),
            grad: a.alumni.graduationYear,
            email: safeCell(a.alumni.email),
            phone: safeCell(a.alumni.phone),
            status: APPLICATION_LABEL[a.status] ?? a.status,
            date: a.createdAt,
          })),
        ),
      );
    } else {
      buffer = await buildTablePdf(
        {
          title: 'Pelamar Lowongan',
          subtitle: `${count} pelamar dari alumni prodi`,
          emptyText: 'Belum ada alumni prodi Anda yang melamar lowongan ini.',
          columns: [
            { title: 'NIM', weight: 12 },
            { title: 'Nama', weight: 22, bold: true },
            { title: 'Program studi', weight: 22 },
            { title: 'Lulus', weight: 7 },
            { title: 'Email', weight: 22 },
            { title: 'No. HP', weight: 14 },
            { title: 'Status', weight: 12 },
            { title: 'Melamar', weight: 12 },
          ],
          groups: groups.map((g) => ({
            heading: `${g.job.title} — ${g.job.company.name}`,
            note: `Batas lamaran ${fmtDay(g.job.deadline)} · ${g.applications.length} pelamar`,
            rows: g.applications.map((a) => [
              a.alumni.nim,
              a.alumni.name,
              prodi(a.alumni),
              String(a.alumni.graduationYear),
              a.alumni.email ?? '',
              a.alumni.phone ?? '',
              APPLICATION_LABEL[a.status] ?? a.status,
              fmtDay(a.createdAt),
            ]),
          })),
        },
        await this.pdfMeta(user),
      );
    }
    await this.audit.log({ userId: user.id, action: 'career.export_applicants', subjectType: 'job_posting', subjectId: jobId, newValues: { format, rows: count }, meta });
    const name = jobId ? `pelamar-lowongan-${jobId}` : 'pelamar-lowongan-prodi';
    return { buffer, filename: `${name}.${format}`, format };
  }

  async exportParticipants(user: AuthUser, seminarId: bigint | undefined, format: ExportFormat, meta: RequestMeta) {
    const groups = await this.participantGroups(user, seminarId);
    const count = groups.reduce((t, g) => t + g.participants.length, 0);
    const prodi = (a: { studyProgram: { level: string; name: string } }) => `${a.studyProgram.level} ${a.studyProgram.name}`;
    let buffer: Buffer;
    if (format === 'xlsx') {
      buffer = await this.xlsx(
        'Peserta',
        [
          { header: 'Seminar', key: 'seminar', width: 36 },
          { header: 'Tanggal seminar', key: 'when', width: 18 },
          { header: 'Penyelenggara', key: 'org', width: 24 },
          { header: 'NIM', key: 'nim', width: 16 },
          { header: 'Nama', key: 'name', width: 28 },
          { header: 'Program studi', key: 'prodi', width: 30 },
          { header: 'Tahun lulus', key: 'grad', width: 12 },
          { header: 'Email', key: 'email', width: 30 },
          { header: 'No. HP', key: 'phone', width: 18 },
          { header: 'Waktu daftar', key: 'date', width: 18 },
        ],
        groups.flatMap((g) =>
          g.participants.map((p) => ({
            seminar: g.seminar.title,
            when: g.seminar.startsAt,
            org: g.seminar.company?.name ?? 'Kampus',
            nim: safeCell(p.alumni.nim),
            name: safeCell(p.alumni.name),
            prodi: prodi(p.alumni),
            grad: p.alumni.graduationYear,
            email: safeCell(p.email),
            phone: safeCell(p.phone ?? p.alumni.phone),
            date: p.createdAt,
          })),
        ),
      );
    } else {
      buffer = await buildTablePdf(
        {
          title: 'Peserta Seminar',
          subtitle: `${count} pendaftaran alumni prodi`,
          emptyText: 'Belum ada alumni prodi Anda yang mendaftar seminar ini.',
          columns: [
            { title: 'NIM', weight: 12 },
            { title: 'Nama', weight: 24, bold: true },
            { title: 'Program studi', weight: 24 },
            { title: 'Lulus', weight: 7 },
            { title: 'Email', weight: 24 },
            { title: 'No. HP', weight: 14 },
            { title: 'Daftar', weight: 12 },
          ],
          groups: groups.map((g) => ({
            heading: g.seminar.title,
            note: `${fmtDay(g.seminar.startsAt)} · ${g.seminar.company?.name ?? 'Kampus'} · ${g.participants.length} alumni prodi`,
            rows: g.participants.map((p) => [
              p.alumni.nim,
              p.alumni.name,
              prodi(p.alumni),
              String(p.alumni.graduationYear),
              p.email,
              p.phone ?? p.alumni.phone ?? '',
              fmtDay(p.createdAt),
            ]),
          })),
        },
        await this.pdfMeta(user),
      );
    }
    await this.audit.log({ userId: user.id, action: 'career.export_participants', subjectType: 'seminar', subjectId: seminarId, newValues: { format, rows: count }, meta });
    const name = seminarId ? `peserta-seminar-${seminarId}` : 'peserta-seminar-prodi';
    return { buffer, filename: `${name}.${format}`, format };
  }

  /** Lowongan yang terbuka untuk prodi dalam cakupan (atau untuk semua prodi). */
  async jobs(user: AuthUser) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const jobs = await this.prisma.jobPosting.findMany({
      where: this.visibleJobsWhere(scope),
      include: {
        company: { select: { name: true, industry: true, city: true } },
        studyPrograms: { include: { studyProgram: { select: { id: true, name: true, level: true } } } },
      },
      orderBy: [{ status: 'desc' }, { deadline: 'asc' }],
      take: 300,
    });
    // Pelamar dari prodi dalam cakupan saja.
    const counts = await this.prisma.jobApplication.groupBy({
      by: ['jobPostingId', 'status'],
      where: { jobPostingId: { in: jobs.map((j) => j.id) }, ...(scope ? { alumni: { studyProgramId: { in: scope } } } : {}) },
      _count: { _all: true },
    });
    const today = new Date(new Date().toISOString().slice(0, 10));
    return jobs.map((j) => {
      const mine = counts.filter((c) => c.jobPostingId === j.id);
      return {
        id: j.id,
        title: j.title,
        employmentType: j.employmentType,
        workMode: j.workMode,
        city: j.city,
        deadline: j.deadline,
        status: j.status,
        isOpen: j.status === 'published' && j.deadline >= today,
        company: j.company,
        allStudyPrograms: j.allStudyPrograms,
        studyPrograms: j.studyPrograms.map((p) => p.studyProgram),
        applicants: mine.reduce((t, c) => t + c._count._all, 0),
        hired: mine.find((c) => c.status === 'hired')?._count._all ?? 0,
      };
    });
  }

  /** Seminar tayang beserta jumlah pendaftar dari alumni dalam cakupan (dicocokkan lewat email). */
  async seminars(user: AuthUser) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const seminars = await this.prisma.seminar.findMany({
      where: { deletedAt: null, status: 'published' },
      select: {
        id: true,
        title: true,
        speaker: true,
        startsAt: true,
        endsAt: true,
        mode: true,
        location: true,
        quota: true,
        company: { select: { name: true } },
        _count: { select: { registrations: true } },
      },
      orderBy: { startsAt: 'desc' },
      take: 200,
    });
    const emails = (
      await this.prisma.alumni.findMany({
        where: { deletedAt: null, email: { not: null }, ...(scope ? { studyProgramId: { in: scope } } : {}) },
        select: { email: true, user: { select: { email: true } } },
      })
    ).flatMap((a) => [a.email, a.user?.email].filter((e): e is string => !!e).map((e) => e.toLowerCase()));
    const mine = emails.length
      ? await this.prisma.seminarRegistration.groupBy({ by: ['seminarId'], where: { seminarId: { in: seminars.map((s) => s.id) }, email: { in: [...new Set(emails)] } }, _count: { _all: true } })
      : [];
    const now = new Date();
    return seminars.map(({ _count, ...s }) => {
      const ends = s.endsAt ?? new Date(s.startsAt.getTime() + 3 * 3600_000);
      return {
        ...s,
        phase: now < s.startsAt ? 'upcoming' : now < ends ? 'ongoing' : 'completed',
        registered: _count.registrations,
        registeredFromScope: mine.find((m) => m.seminarId === s.id)?._count._all ?? 0,
      };
    });
  }
}

@Controller('admin/career')
@Roles('admin_tracer', 'super_admin')
export class CareerReportsController {
  constructor(private readonly svc: CareerReportsService) {}

  @Get('programs')
  programs(@CurrentUser() user: AuthUser) {
    return this.svc.programs(user);
  }

  @Get('alumni')
  list(@CurrentUser() user: AuthUser, @Query() q: AlumniCareerQuery) {
    return this.svc.list(user, q);
  }

  @Get('alumni/export.pdf')
  async exportPdf(@CurrentUser() user: AuthUser, @Query() q: PdfQuery, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    const { buffer, filename } = await this.svc.pdf(user, q, meta);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Get('alumni/:id/pdf')
  async onePdf(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    const { buffer, filename } = await this.svc.pdf(user, { ids: [id] }, meta);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @Get('alumni/:id/cv-url')
  cvUrl(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.svc.cvUrl(user, id);
  }

  @Get('jobs')
  jobs(@CurrentUser() user: AuthUser) {
    return this.svc.jobs(user);
  }

  @Get('seminars')
  seminars(@CurrentUser() user: AuthUser) {
    return this.svc.seminars(user);
  }

  /** Pelamar dari alumni prodi: ?format=xlsx|pdf, &id=<lowongan> untuk satu lowongan, tanpa id = semua lowongan. */
  @Get('jobs/applicants/export')
  async exportApplicants(@CurrentUser() user: AuthUser, @Query() q: ExportQuery, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    send(res, await this.svc.exportApplicants(user, q.id, q.format, meta));
  }

  /** Peserta seminar dari alumni prodi: ?format=xlsx|pdf, &id=<seminar> untuk satu seminar. */
  @Get('seminars/participants/export')
  async exportParticipants(@CurrentUser() user: AuthUser, @Query() q: ExportQuery, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    send(res, await this.svc.exportParticipants(user, q.id, q.format, meta));
  }
}

function send(res: Response, f: { buffer: Buffer; filename: string; format: ExportFormat }) {
  res.setHeader('Content-Type', f.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${f.filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(f.buffer);
}

@Module({ controllers: [CareerReportsController], providers: [CareerReportsService] })
export class CareerReportsModule {}
