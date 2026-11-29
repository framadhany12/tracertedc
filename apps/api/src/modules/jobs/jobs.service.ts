import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { EmploymentType, Prisma, WorkMode } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import { findOrCreateSkill } from '../../common/skills';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { AlumniService } from '../alumni/alumni.service';
import { AuditService } from '../audit/audit.service';
import { CompaniesService } from '../companies/companies.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface JobInput {
  title: string;
  description: string;
  requirements?: string | null;
  employmentType: EmploymentType;
  workMode?: WorkMode;
  city?: string | null;
  province?: string | null;
  salaryMin?: bigint | null;
  salaryMax?: bigint | null;
  showSalary?: boolean;
  minGpa?: number | null;
  allStudyPrograms?: boolean;
  studyProgramIds?: bigint[];
  skillIds?: bigint[];
  quota?: number | null;
  deadline: Date;
}

export interface JobSearch {
  q?: string;
  workMode?: WorkMode;
  employmentType?: EmploymentType;
  matchingOnly?: boolean;
}

const today = () => new Date(new Date().toISOString().slice(0, 10));

const publicJobInclude = {
  company: { select: { id: true, name: true, industry: true, city: true, province: true, website: true, description: true } },
  studyPrograms: { include: { studyProgram: { select: { id: true, name: true, level: true } } } },
  skills: { include: { skill: true } },
} satisfies Prisma.JobPostingInclude;

@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');

  constructor(
    private readonly prisma: PrismaService,
    private readonly alumniService: AlumniService,
    private readonly notifications: NotificationsService,
    private readonly companies: CompaniesService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------ employer

  /** Keahlian sesuai kebutuhan perusahaan yang belum ada di master; nama yang sama dipakai ulang. */
  addSkill(name: string) {
    return findOrCreateSkill(this.prisma, name);
  }

  async listForCompany(companyId: bigint) {
    const jobs = await this.prisma.jobPosting.findMany({
      where: { companyId, deletedAt: null },
      orderBy: [{ status: 'asc' }, { deadline: 'asc' }],
    });
    const counts = await this.prisma.jobApplication.groupBy({
      by: ['jobPostingId', 'status'],
      where: { jobPostingId: { in: jobs.map((j) => j.id) } },
      _count: { _all: true },
    });
    return jobs.map((job) => {
      const byStatus: Record<string, number> = {};
      counts.filter((c) => c.jobPostingId === job.id).forEach((c) => (byStatus[c.status] = c._count._all));
      return { ...job, applicationCounts: byStatus };
    });
  }

  async getForCompany(companyId: bigint, id: bigint) {
    const job = await this.prisma.jobPosting.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { ...publicJobInclude, _count: { select: { applications: true } } },
    });
    if (!job) throw notFound('Lowongan');
    return job;
  }

  private validate(input: Partial<JobInput>) {
    if (input.salaryMin && input.salaryMax && input.salaryMin > input.salaryMax) {
      throw new AppException('VALIDATION_FAILED', 'Gaji minimum lebih besar dari gaji maksimum.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (input.allStudyPrograms === false && input.studyProgramIds && !input.studyProgramIds.length) {
      throw new AppException('VALIDATION_FAILED', 'Pilih minimal satu prodi, atau buka untuk semua prodi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  async create(companyId: bigint, userId: bigint, input: JobInput) {
    this.validate(input);
    const { studyProgramIds = [], skillIds = [], minGpa, ...fields } = input;
    const job = await this.prisma.jobPosting.create({
      data: {
        ...fields,
        minGpa: minGpa ?? null,
        allStudyPrograms: input.allStudyPrograms ?? studyProgramIds.length === 0,
        companyId,
        createdById: userId,
        studyPrograms: { create: studyProgramIds.map((studyProgramId) => ({ studyProgramId })) },
        skills: { create: skillIds.map((skillId) => ({ skillId })) },
      },
    });
    return this.getForCompany(companyId, job.id);
  }

  /**
   * Kualifikasi inti (prodi, IPK) terkunci begitu ada pelamar.
   * Bila perusahaan mengubah isi lowongan yang sedang tayang, lowongan kembali menunggu verifikasi admin
   * supaya isi yang tayang selalu isi yang sudah disetujui. Batas lamaran, kuota, dan tampil-gaji boleh diubah langsung.
   */
  async update(companyId: bigint, id: bigint, input: Partial<JobInput>, by: 'company' | 'admin' = 'company') {
    const job = await this.getForCompany(companyId, id);
    this.validate(input);
    const { studyProgramIds, skillIds, minGpa, ...fields } = input;
    const needsReview = by === 'company' && job.status === 'published' && this.contentChanged(job, input);
    if (job._count.applications > 0) {
      const gpaChanged = minGpa !== undefined && Number(job.minGpa ?? 0) !== Number(minGpa ?? 0);
      const programsChanged =
        (input.allStudyPrograms !== undefined && input.allStudyPrograms !== job.allStudyPrograms) ||
        (studyProgramIds !== undefined &&
          studyProgramIds.map(String).sort().join() !== job.studyPrograms.map((p) => p.studyProgramId.toString()).sort().join());
      if (gpaChanged || programsChanged) {
        throw new AppException(
          'VALIDATION_FAILED',
          'Lowongan sudah punya pelamar. Prodi dan IPK minimum tidak bisa diubah; deskripsi dan deadline masih bisa.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.jobPosting.update({
        where: { id },
        data: {
          ...fields,
          ...(minGpa !== undefined ? { minGpa } : {}),
          ...(needsReview ? { status: 'pending', submittedAt: new Date(), reviewNote: null } : {}),
        },
      });
      if (studyProgramIds) {
        await tx.jobPostingStudyProgram.deleteMany({ where: { jobPostingId: id } });
        await tx.jobPostingStudyProgram.createMany({ data: studyProgramIds.map((studyProgramId) => ({ jobPostingId: id, studyProgramId })) });
      }
      if (skillIds) {
        await tx.jobPostingSkill.deleteMany({ where: { jobPostingId: id } });
        await tx.jobPostingSkill.createMany({ data: skillIds.map((skillId) => ({ jobPostingId: id, skillId })) });
      }
    });
    if (needsReview) await this.notifyReviewers(job, true);
    return this.getForCompany(companyId, id);
  }

  /** Apakah perubahan menyentuh isi yang dilihat pelamar (bukan sekadar batas lamaran/kuota/tampil-gaji). */
  private contentChanged(
    job: Awaited<ReturnType<JobsService['getForCompany']>>,
    input: Partial<JobInput>,
  ) {
    const same = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '');
    const scalar: (keyof JobInput & keyof typeof job)[] = ['title', 'description', 'requirements', 'employmentType', 'workMode', 'city', 'province', 'salaryMin', 'salaryMax', 'allStudyPrograms'];
    if (scalar.some((k) => input[k] !== undefined && !same(input[k], job[k]))) return true;
    if (input.minGpa !== undefined && Number(input.minGpa ?? 0) !== Number(job.minGpa ?? 0)) return true;
    const ids = (xs: { toString(): string }[]) => xs.map(String).sort().join();
    if (input.studyProgramIds !== undefined && ids(input.studyProgramIds) !== ids(job.studyPrograms.map((p) => p.studyProgramId))) return true;
    if (input.skillIds !== undefined && ids(input.skillIds) !== ids(job.skills.map((s) => s.skillId))) return true;
    return false;
  }

  private assertPublishable(job: { deadline: Date; status: string; closedReason: string | null }) {
    if (job.deadline < today()) {
      throw new AppException('JOB_CLOSED', 'Batas lamaran sudah lewat. Perpanjang dulu sebelum menayangkan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (job.status === 'closed' && job.closedReason === 'company_suspended') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Lowongan ditutup karena suspend perusahaan.', HttpStatus.CONFLICT);
    }
  }

  /**
   * Perusahaan: lowongan diajukan ke admin (status pending), belum tayang.
   * Admin (super admin memasang atas nama perusahaan): langsung tayang karena admin adalah verifikatornya.
   */
  async publish(companyId: bigint, id: bigint, by: 'company' | 'admin' = 'company', reviewerId?: bigint) {
    const job = await this.getForCompany(companyId, id);
    if (job.status === 'published') return job;
    if (by === 'company' && job.status === 'pending') return job;
    this.assertPublishable(job);
    if (by === 'company') {
      await this.prisma.jobPosting.update({ where: { id }, data: { status: 'pending', submittedAt: new Date(), reviewNote: null } });
      await this.notifyReviewers(job, false);
      return this.getForCompany(companyId, id);
    }
    return this.goLive(job, reviewerId ?? null);
  }

  private async goLive(job: Awaited<ReturnType<JobsService['getForCompany']>>, reviewerId: bigint | null) {
    await this.prisma.jobPosting.update({
      where: { id: job.id },
      data: {
        status: 'published',
        publishedAt: job.publishedAt ?? new Date(),
        closedAt: null,
        closedReason: null,
        ...(reviewerId ? { reviewedById: reviewerId, reviewedAt: new Date(), reviewNote: null } : {}),
      },
    });
    // Hanya saat tayang pertama kali; menayangkan ulang setelah ditutup tidak mengirim ulang.
    if (!job.publishedAt) await this.announceToAlumni(job);
    return this.getForCompany(job.companyId, job.id);
  }

  // ------------------------------------------------------------ verifikasi admin

  /** Admin universitas & super admin: antrean verifikasi lowongan perusahaan. */
  async listForReview(user: AuthUser) {
    await this.companies.assertReviewer(user);
    return this.prisma.jobPosting.findMany({
      // Draf masih ruang kerja perusahaan; admin melihat yang sudah pernah diajukan.
      where: { deletedAt: null, status: { not: 'draft' }, company: { deletedAt: null } },
      include: {
        ...publicJobInclude,
        company: { select: { id: true, name: true, industry: true, city: true, province: true, status: true, contactName: true, contactPhone: true, contactEmail: true } },
        reviewedBy: { select: { name: true } },
        _count: { select: { applications: true } },
      },
      orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
      take: 500,
    });
  }

  async review(user: AuthUser, id: bigint, decision: 'approve' | 'reject', note: string | undefined, meta: RequestMeta) {
    await this.companies.assertReviewer(user);
    const companyId = await this.companyIdOf(id);
    const job = await this.getForCompany(companyId, id);
    if (job.status !== 'pending') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Lowongan ini tidak sedang menunggu verifikasi.', HttpStatus.CONFLICT);
    }
    const reason = note?.trim() || null;
    if (decision === 'reject' && !reason) throw new AppException('VALIDATION_FAILED', 'Alasan penolakan wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);

    if (decision === 'approve') {
      await this.assertCompanyApproved(companyId);
      this.assertPublishable(job);
      await this.goLive(job, user.id);
    } else {
      await this.prisma.jobPosting.update({ where: { id }, data: { status: 'rejected', reviewNote: reason, reviewedById: user.id, reviewedAt: new Date() } });
    }
    await this.audit.log({
      userId: user.id,
      action: `job.${decision}`,
      subjectType: 'job_posting',
      subjectId: id,
      oldValues: { status: 'pending' },
      newValues: { status: decision === 'approve' ? 'published' : 'rejected', note: reason },
      meta,
    });
    await this.notifyCompany(job, decision, reason);
    return this.getForCompany(companyId, id);
  }

  private async notifyReviewers(job: { id: bigint; title: string; company: { name: string } }, changed: boolean) {
    try {
      await this.notifications.notify(await this.companies.reviewerIds(), {
        type: 'job.submitted',
        title: changed ? `${job.company.name} mengubah lowongan yang tayang` : `${job.company.name} mengajukan lowongan`,
        body: job.title,
        data: { url: '/admin/lowongan' },
      });
    } catch (e) {
      this.logger.error(`Gagal memberi tahu admin soal lowongan ${job.id}: ${(e as Error).message}`);
    }
  }

  private async notifyCompany(job: { id: bigint; title: string; companyId: bigint }, decision: 'approve' | 'reject', reason: string | null) {
    try {
      const members = await this.prisma.companyUser.findMany({ where: { companyId: job.companyId }, select: { userId: true } });
      await this.notifications.notify(
        members.map((m) => m.userId),
        {
          type: `job.${decision === 'approve' ? 'approved' : 'rejected'}`,
          title: decision === 'approve' ? `Lowongan "${job.title}" disetujui dan sudah tayang` : `Lowongan "${job.title}" belum disetujui`,
          body: reason ?? undefined,
          data: { url: `/rekrutmen/lowongan/${job.id}` },
        },
      );
    } catch (e) {
      this.logger.error(`Gagal memberi tahu perusahaan soal lowongan ${job.id}: ${(e as Error).message}`);
    }
  }

  /** Kegagalan notifikasi tidak membatalkan publikasi yang sudah tersimpan. */
  private async announceToAlumni(job: { id: bigint; title: string; allStudyPrograms: boolean; company: { name: string }; studyPrograms: { studyProgramId: bigint }[] }) {
    try {
      await this.notifications.notifyAlumni(
        {
          type: 'job.published',
          title: `Lowongan baru: ${job.title}`,
          body: `${job.company.name} membuka lowongan untuk lulusan prodi Anda.`,
          data: { url: `/lowongan/${job.id}` },
        },
        job.allStudyPrograms ? {} : { studyProgramIds: job.studyPrograms.map((p) => p.studyProgramId) },
      );
    } catch (e) {
      this.logger.error(`Gagal mengirim notifikasi lowongan ${job.id}: ${(e as Error).message}`);
    }
  }

  async close(companyId: bigint, id: bigint) {
    const job = await this.getForCompany(companyId, id);
    if (job.status !== 'published') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya lowongan yang tayang yang bisa ditutup.', HttpStatus.CONFLICT);
    }
    await this.prisma.jobPosting.update({ where: { id }, data: { status: 'closed', closedReason: 'manual', closedAt: new Date() } });
    return this.getForCompany(companyId, id);
  }

  // ------------------------------------------------------------ alumni

  /** Loker yang terlihat alumni: tayang, deadline belum lewat, perusahaan masih approved. */
  private openWhere(): Prisma.JobPostingWhereInput {
    return { status: 'published', deletedAt: null, deadline: { gte: today() }, company: { status: 'approved', deletedAt: null } };
  }

  matches(
    job: { allStudyPrograms: boolean; minGpa: Prisma.Decimal | null; studyPrograms: { studyProgramId: bigint }[] },
    alumni: { studyProgramId: bigint; gpa: Prisma.Decimal | null },
  ) {
    const programOk = job.allStudyPrograms || job.studyPrograms.some((p) => p.studyProgramId === alumni.studyProgramId);
    const gpaOk = !job.minGpa || (alumni.gpa !== null && Number(alumni.gpa) >= Number(job.minGpa));
    return { programOk, gpaOk, matches: programOk && gpaOk };
  }

  async searchForAlumni(userId: bigint, search: JobSearch) {
    const alumni = await this.alumniService.forUser(userId);
    const where: Prisma.JobPostingWhereInput = {
      ...this.openWhere(),
      workMode: search.workMode,
      employmentType: search.employmentType,
      ...(search.q
        ? { OR: [{ title: { contains: search.q } }, { description: { contains: search.q } }, { company: { name: { contains: search.q } } }] }
        : {}),
    };
    const [jobs, applied] = await Promise.all([
      this.prisma.jobPosting.findMany({ where, include: publicJobInclude, orderBy: { publishedAt: 'desc' }, take: 100 }),
      this.prisma.jobApplication.findMany({ where: { alumniId: alumni.id }, select: { jobPostingId: true, status: true } }),
    ]);
    const appliedMap = new Map(applied.map((a) => [a.jobPostingId.toString(), a.status]));
    const result = jobs.map((job) => ({
      ...this.hideSalary(job),
      fit: this.matches(job, alumni),
      applicationStatus: appliedMap.get(job.id.toString()) ?? null,
    }));
    return search.matchingOnly ? result.filter((j) => j.fit.matches) : result;
  }

  async detailForAlumni(userId: bigint, id: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    const job = await this.prisma.jobPosting.findFirst({ where: { id, deletedAt: null }, include: publicJobInclude });
    if (!job) throw notFound('Lowongan');
    const application = await this.prisma.jobApplication.findUnique({
      where: { jobPostingId_alumniId: { jobPostingId: id, alumniId: alumni.id } },
      select: { id: true, status: true },
    });
    const open = await this.prisma.jobPosting.count({ where: { id, ...this.openWhere() } });
    // Loker tutup tetap bisa dibuka bila alumni sudah melamar (untuk melihat status).
    if (!open && !application) throw new AppException('JOB_CLOSED', 'Lowongan ini sudah ditutup.', HttpStatus.GONE);
    return { ...this.hideSalary(job), isOpen: open > 0, fit: this.matches(job, alumni), application };
  }

  private hideSalary<T extends { showSalary: boolean; salaryMin: bigint | null; salaryMax: bigint | null }>(job: T): T {
    return job.showSalary ? job : { ...job, salaryMin: null, salaryMax: null };
  }

  // ------------------------------------------------------------ publik (landing page)

  /**
   * Loker tayang untuk pengunjung tanpa login, dikelompokkan per perusahaan.
   * Tanpa data pelamar, kuota, atau gaji yang disembunyikan perusahaan.
   */
  async publicListing(search: { q?: string; studyProgramId?: bigint }) {
    const q = search.q?.trim();
    const jobs = await this.prisma.jobPosting.findMany({
      where: {
        ...this.openWhere(),
        ...(q ? { OR: [{ title: { contains: q } }, { company: { name: { contains: q } } }, { company: { industry: { contains: q } } }] } : {}),
        ...(search.studyProgramId
          ? { OR: [{ allStudyPrograms: true }, { studyPrograms: { some: { studyProgramId: search.studyProgramId } } }] }
          : {}),
      },
      select: {
        id: true,
        title: true,
        description: true,
        employmentType: true,
        workMode: true,
        city: true,
        province: true,
        showSalary: true,
        salaryMin: true,
        salaryMax: true,
        allStudyPrograms: true,
        deadline: true,
        publishedAt: true,
        studyPrograms: { select: { studyProgram: { select: { id: true, name: true, level: true } } } },
        company: {
          select: {
            id: true,
            name: true,
            industry: true,
            city: true,
            province: true,
            website: true,
            description: true,
            studyPrograms: { select: { studyProgram: { select: { id: true, name: true, level: true } } } },
          },
        },
      },
      orderBy: [{ publishedAt: 'desc' }],
      take: 300,
    });

    const groups = new Map<string, { company: (typeof jobs)[number]['company']; jobs: Omit<(typeof jobs)[number], 'company'>[] }>();
    for (const { company, ...job } of jobs) {
      const key = company.id.toString();
      if (!groups.has(key)) groups.set(key, { company, jobs: [] });
      const description = job.description.length > 280 ? `${job.description.slice(0, 277).trimEnd()}…` : job.description;
      groups.get(key)!.jobs.push({ ...this.hideSalary(job), description });
    }
    return [...groups.values()];
  }

  // ------------------------------------------------------------ super admin (atas nama perusahaan)

  async listAll() {
    return this.prisma.jobPosting.findMany({
      where: { deletedAt: null, company: { deletedAt: null } },
      include: { company: { select: { id: true, name: true, status: true } }, _count: { select: { applications: true } } },
      orderBy: [{ status: 'asc' }, { deadline: 'desc' }],
      take: 500,
    });
  }

  async companyIdOf(id: bigint) {
    const job = await this.prisma.jobPosting.findFirst({ where: { id, deletedAt: null }, select: { companyId: true } });
    if (!job) throw notFound('Lowongan');
    return job.companyId;
  }

  /** Super admin memasang loker atas nama perusahaan; perusahaan tetap harus sudah terverifikasi. */
  async assertCompanyApproved(companyId: bigint) {
    const company = await this.prisma.company.findFirst({ where: { id: companyId, deletedAt: null }, select: { status: true } });
    if (!company) throw notFound('Perusahaan');
    if (company.status !== 'approved') {
      throw new AppException('COMPANY_NOT_APPROVED', 'Lowongan hanya bisa dipasang untuk perusahaan yang sudah terverifikasi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  approvedCompanies() {
    return this.prisma.company.findMany({ where: { status: 'approved', deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  async assertOpen(id: bigint) {
    const job = await this.prisma.jobPosting.findFirst({ where: { id, ...this.openWhere() }, include: publicJobInclude });
    if (!job) throw new AppException('JOB_CLOSED', 'Lowongan ini sudah ditutup atau melewati deadline.', HttpStatus.CONFLICT);
    return job;
  }

}
