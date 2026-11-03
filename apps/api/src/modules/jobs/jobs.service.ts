import { HttpStatus, Injectable } from '@nestjs/common';
import { EmploymentType, Prisma, WorkMode } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly alumniService: AlumniService,
  ) {}

  // ------------------------------------------------------------ employer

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

  /** Kualifikasi inti (prodi, IPK) terkunci begitu ada pelamar. */
  async update(companyId: bigint, id: bigint, input: Partial<JobInput>) {
    const job = await this.getForCompany(companyId, id);
    this.validate(input);
    const { studyProgramIds, skillIds, minGpa, ...fields } = input;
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
      await tx.jobPosting.update({ where: { id }, data: { ...fields, ...(minGpa !== undefined ? { minGpa } : {}) } });
      if (studyProgramIds) {
        await tx.jobPostingStudyProgram.deleteMany({ where: { jobPostingId: id } });
        await tx.jobPostingStudyProgram.createMany({ data: studyProgramIds.map((studyProgramId) => ({ jobPostingId: id, studyProgramId })) });
      }
      if (skillIds) {
        await tx.jobPostingSkill.deleteMany({ where: { jobPostingId: id } });
        await tx.jobPostingSkill.createMany({ data: skillIds.map((skillId) => ({ jobPostingId: id, skillId })) });
      }
    });
    return this.getForCompany(companyId, id);
  }

  async publish(companyId: bigint, id: bigint) {
    const job = await this.getForCompany(companyId, id);
    if (job.status === 'published') return job;
    if (job.deadline < today()) {
      throw new AppException('JOB_CLOSED', 'Deadline sudah lewat. Perpanjang deadline sebelum mempublikasikan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (job.status === 'closed' && job.closedReason === 'company_suspended') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Lowongan ditutup karena suspend perusahaan.', HttpStatus.CONFLICT);
    }
    await this.prisma.jobPosting.update({
      where: { id },
      data: { status: 'published', publishedAt: job.publishedAt ?? new Date(), closedAt: null, closedReason: null },
    });
    return this.getForCompany(companyId, id);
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

  async assertOpen(id: bigint) {
    const job = await this.prisma.jobPosting.findFirst({ where: { id, ...this.openWhere() }, include: publicJobInclude });
    if (!job) throw new AppException('JOB_CLOSED', 'Lowongan ini sudah ditutup atau melewati deadline.', HttpStatus.CONFLICT);
    return job;
  }

}
