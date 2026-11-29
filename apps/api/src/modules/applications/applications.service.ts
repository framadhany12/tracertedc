import { HttpStatus, Injectable } from '@nestjs/common';
import { ApplicationStatus, InterviewMode, Prisma } from '@prisma/client';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { assertTransition, ApplicationActor } from '../../common/state-machines/application';
import { RealtimeService } from '../../infra/realtime';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';
import { CareerService } from '../career/career.service';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';

type Tx = Prisma.TransactionClient;

export interface InterviewInput {
  scheduledAt: Date;
  durationMinutes?: number;
  mode: InterviewMode;
  location?: string;
  notes?: string;
}

export interface StatusChangeInput {
  status: ApplicationStatus;
  note?: string;
  rejectionReason?: string;
  internalNotes?: string;
  interview?: InterviewInput;
}

const STATUS_TITLE: Record<ApplicationStatus, string> = {
  applied: 'Lamaran terkirim',
  reviewed: 'Lamaran Anda sedang ditinjau',
  interview: 'Anda diundang wawancara',
  hired: 'Selamat, Anda diterima',
  rejected: 'Lamaran tidak dilanjutkan',
  withdrawn: 'Lamaran ditarik',
};

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alumniService: AlumniService,
    private readonly jobs: JobsService,
    private readonly career: CareerService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
  ) {}

  // ------------------------------------------------------------ alumni

  async apply(userId: bigint, jobId: bigint, coverLetter?: string, invitationId?: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    const job = await this.jobs.assertOpen(jobId);
    const existing = await this.prisma.jobApplication.findUnique({
      where: { jobPostingId_alumniId: { jobPostingId: jobId, alumniId: alumni.id } },
    });
    if (existing) throw new AppException('ALREADY_APPLIED', 'Anda sudah melamar lowongan ini.', HttpStatus.CONFLICT);

    const cv = await this.alumniService.assertCanApply(alumni.id);
    // Tidak memenuhi prodi/IPK tetap boleh melamar; perusahaan yang memutuskan.
    const fit = this.jobs.matches(job, alumni);
    const employerIds = (await this.prisma.companyUser.findMany({ where: { companyId: job.companyId } })).map((m) => m.userId);

    return this.prisma.$transaction(async (tx) => {
      const application = await tx.jobApplication.create({
        data: {
          jobPostingId: jobId,
          alumniId: alumni.id,
          jobInvitationId: invitationId ?? null,
          cvDocumentId: cv?.id ?? null,
          coverLetter: coverLetter?.trim() || null,
          meetsRequirements: fit.matches,
          statusChangedAt: new Date(),
          histories: { create: { toStatus: 'applied', changedById: userId } },
        },
      });
      await this.notifications.notify(
        employerIds,
        {
          type: 'application.new',
          title: `Pelamar baru: ${alumni.name}`,
          body: job.title,
          data: { url: `/rekrutmen/lowongan/${jobId}`, applicationId: application.id.toString() },
          channels: ['email'],
        },
        tx,
      );
      if (invitationId) {
        await tx.conversation.create({ data: { jobApplicationId: application.id, companyId: job.companyId, alumniId: alumni.id, openedReason: 'invitation' } });
      }
      this.realtime.emit(`company:${job.companyId}`, 'application:new', { jobId: jobId.toString(), applicationId: application.id.toString() });
      return application;
    });
  }

  async listForAlumni(userId: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    return this.prisma.jobApplication.findMany({
      where: { alumniId: alumni.id },
      select: {
        id: true,
        status: true,
        rejectionReason: true,
        meetsRequirements: true,
        createdAt: true,
        statusChangedAt: true,
        jobPosting: { select: { id: true, title: true, city: true, workMode: true, company: { select: { name: true } } } },
        histories: { orderBy: { createdAt: 'asc' }, select: { toStatus: true, createdAt: true, note: true } },
        interviews: { orderBy: { scheduledAt: 'desc' } },
        careerEntries: { where: { deletedAt: null }, select: { id: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  private async ownApplication(userId: bigint, applicationId: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: { jobPosting: { include: { company: true } } },
    });
    if (!application) throw notFound('Lamaran');
    if (application.alumniId !== alumni.id) throw forbidden();
    return { alumni, application };
  }

  async withdraw(userId: bigint, applicationId: bigint) {
    const { application } = await this.ownApplication(userId, applicationId);
    return this.changeStatus(application.id, application.status, { status: 'withdrawn' }, userId, 'alumni');
  }

  async respondInterview(userId: bigint, interviewId: bigint, action: 'confirm' | 'reschedule', note?: string) {
    const interview = await this.prisma.interviewSchedule.findUnique({ where: { id: interviewId } });
    if (!interview) throw notFound('Jadwal wawancara');
    const { application } = await this.ownApplication(userId, interview.jobApplicationId);
    if (interview.status !== 'proposed' && interview.status !== 'reschedule_requested') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Jadwal ini sudah tidak bisa diubah.', HttpStatus.CONFLICT);
    }
    if (action === 'reschedule' && !note?.trim()) {
      throw new AppException('VALIDATION_FAILED', 'Tulis waktu alternatif yang Anda usulkan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const employerIds = (await this.prisma.companyUser.findMany({ where: { companyId: application.jobPosting.companyId } })).map((m) => m.userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.interviewSchedule.update({
        where: { id: interviewId },
        data: { status: action === 'confirm' ? 'confirmed' : 'reschedule_requested', alumniResponseNote: note ?? null },
      });
      await this.notifications.notify(
        employerIds,
        {
          type: `interview.${action}`,
          title: action === 'confirm' ? 'Pelamar mengonfirmasi jadwal wawancara' : 'Pelamar meminta jadwal ulang',
          body: note,
          data: { url: `/rekrutmen/lamaran/${application.id}` },
        },
        tx,
      );
    });
    return { ok: true };
  }

  /** Menutup loop rekrutmen → IKU: alumni mengonfirmasi, sistem tidak menulis karir diam-diam. */
  async confirmHired(userId: bigint, applicationId: bigint, startDate: Date) {
    const { alumni, application } = await this.ownApplication(userId, applicationId);
    if (application.status !== 'hired') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Lamaran ini belum berstatus diterima.', HttpStatus.CONFLICT);
    }
    const already = await this.prisma.careerEntry.findFirst({ where: { jobApplicationId: application.id, deletedAt: null } });
    if (already) return already;
    const job = application.jobPosting;
    return this.career.addEntry(alumni.id, {
      activityType: 'bekerja',
      employmentType: job.employmentType,
      organizationName: job.company.name,
      position: job.title,
      province: job.province ?? job.company.province,
      salaryAmount: job.salaryMin && job.salaryMax ? (job.salaryMin + job.salaryMax) / 2n : (job.salaryMin ?? null),
      startDate,
      source: 'hired',
      jobApplicationId: application.id,
    });
  }

  // ------------------------------------------------------------ employer

  async listForJob(companyId: bigint, jobId: bigint) {
    await this.jobs.getForCompany(companyId, jobId);
    return this.prisma.jobApplication.findMany({
      where: { jobPostingId: jobId },
      select: {
        id: true,
        status: true,
        meetsRequirements: true,
        createdAt: true,
        statusChangedAt: true,
        alumni: {
          select: {
            name: true,
            graduationYear: true,
            gpa: true,
            headline: true,
            studyProgram: { select: { name: true, level: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async detailForEmployer(companyId: bigint, userId: bigint, applicationId: bigint) {
    const first = await this.loadForEmployer(companyId, applicationId);
    // Dibuka pertama kali → otomatis ditinjau.
    if (first.status !== 'applied') return first;
    await this.changeStatus(first.id, 'applied', { status: 'reviewed' }, userId, 'employer');
    return this.loadForEmployer(companyId, applicationId);
  }

  private async loadForEmployer(companyId: bigint, applicationId: bigint) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        jobPosting: { select: { id: true, title: true, companyId: true } },
        // Kontak boleh terlihat: alumni sudah melamar ke perusahaan ini.
        alumni: {
          select: {
            name: true,
            nim: true,
            email: true,
            phone: true,
            gpa: true,
            graduationYear: true,
            headline: true,
            summary: true,
            city: true,
            province: true,
            studyProgram: { select: { name: true, level: true } },
            skills: { include: { skill: true } },
            careerEntries: { where: { deletedAt: null }, orderBy: { startDate: 'desc' } },
            // Sertifikasi, pelatihan, seminar, dan pengalaman organisasi beserta tautan buktinya.
            certifications: {
              select: { id: true, category: true, name: true, issuer: true, role: true, issuedAt: true, expiresAt: true, credentialUrl: true },
              orderBy: [{ category: 'asc' }, { issuedAt: 'desc' }],
            },
          },
        },
        cvDocument: { select: { id: true, title: true } },
        conversation: { select: { id: true } },
        histories: { orderBy: { createdAt: 'asc' } },
        interviews: { orderBy: { scheduledAt: 'desc' } },
      },
    });
    if (!application || application.jobPosting.companyId !== companyId) throw notFound('Lamaran');
    return application;
  }

  async changeByEmployer(companyId: bigint, userId: bigint, applicationId: bigint, input: StatusChangeInput) {
    const application = await this.prisma.jobApplication.findUnique({
      where: { id: applicationId },
      include: { jobPosting: { select: { companyId: true } } },
    });
    if (!application || application.jobPosting.companyId !== companyId) throw notFound('Lamaran');
    if (input.status === 'interview' && !input.interview) {
      throw new AppException('VALIDATION_FAILED', 'Isi jadwal wawancara sebelum memindahkan ke tahap wawancara.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (input.interview && input.interview.scheduledAt <= new Date()) {
      throw new AppException('VALIDATION_FAILED', 'Jadwal wawancara harus di masa depan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (input.status === 'interview' && input.interview?.mode === 'offline' && !input.interview.location?.trim()) {
      throw new AppException('VALIDATION_FAILED', 'Wawancara tatap muka wajib punya alamat.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    return this.changeStatus(application.id, application.status, input, userId, 'employer');
  }

  /** Satu-satunya jalan mengubah status lamaran: validasi state machine, catat riwayat, kirim notifikasi. */
  private async changeStatus(
    applicationId: bigint,
    from: ApplicationStatus,
    input: StatusChangeInput,
    actorId: bigint,
    actor: ApplicationActor,
  ) {
    assertTransition(from, input.status, actor);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      // Guard optimistik: status di DB harus masih sama dengan yang divalidasi.
      const { count } = await tx.jobApplication.updateMany({
        where: { id: applicationId, status: from },
        data: {
          status: input.status,
          statusChangedAt: now,
          ...(input.rejectionReason !== undefined ? { rejectionReason: input.rejectionReason } : {}),
          ...(input.internalNotes !== undefined ? { internalNotes: input.internalNotes } : {}),
        },
      });
      if (!count) {
        throw new AppException('INVALID_STATUS_TRANSITION', 'Status lamaran baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
      }
      await tx.applicationStatusHistory.create({
        data: { jobApplicationId: applicationId, fromStatus: from, toStatus: input.status, changedById: actorId, note: input.note },
      });

      const application = await tx.jobApplication.findUniqueOrThrow({
        where: { id: applicationId },
        include: { alumni: true, jobPosting: { include: { company: true } } },
      });
      const job = application.jobPosting;

      if (input.status === 'interview' && input.interview) {
        await tx.interviewSchedule.create({ data: { ...input.interview, jobApplicationId: applicationId, createdById: actorId } });
        await this.openConversation(tx, application.id, job.companyId, application.alumniId);
      }
      if (input.status === 'hired') await this.closeIfQuotaFilled(tx, job.id, job.quota);
      if (input.status === 'hired' || input.status === 'rejected' || input.status === 'withdrawn') {
        await tx.conversation.updateMany({
          where: { jobApplicationId: applicationId, readOnlyAt: null },
          data: { readOnlyAt: new Date(now.getTime() + 30 * 86_400_000) },
        });
      }

      if (actor === 'employer' && application.alumni.userId) {
        await this.notifications.notify(
          [application.alumni.userId],
          {
            type: 'application.status_changed',
            title: STATUS_TITLE[input.status],
            body: `${job.title} · ${job.company.name}${input.status === 'rejected' && input.rejectionReason ? ` · ${input.rejectionReason}` : ''}`,
            data: {
              url: '/lamaran',
              applicationId: applicationId.toString(),
              ...(input.status === 'hired' ? { prompt: 'career', organizationName: job.company.name, position: job.title } : {}),
            },
            // Tabel notifikasi H: semua perubahan via email; interview & hired juga WA.
            channels: input.status === 'interview' || input.status === 'hired' ? ['email', 'whatsapp'] : input.status === 'reviewed' ? [] : ['email'],
          },
          tx,
        );
        this.realtime.toUser(application.alumni.userId, 'application:status', { applicationId: applicationId.toString(), status: input.status });
      }
      if (actor === 'alumni') {
        const employerIds = (await tx.companyUser.findMany({ where: { companyId: job.companyId } })).map((m) => m.userId);
        await this.notifications.notify(
          employerIds,
          { type: 'application.withdrawn', title: `${application.alumni.name} menarik lamaran`, body: job.title, data: { url: `/rekrutmen/lowongan/${job.id}` } },
          tx,
        );
      }
      return { id: applicationId, status: input.status };
    });
  }

  private async openConversation(tx: Tx, applicationId: bigint, companyId: bigint, alumniId: bigint) {
    await tx.conversation.upsert({
      where: { jobApplicationId: applicationId },
      create: { jobApplicationId: applicationId, companyId, alumniId, openedReason: 'interview' },
      update: {},
    });
  }

  private async closeIfQuotaFilled(tx: Tx, jobId: bigint, quota: number | null) {
    if (!quota) return;
    const hired = await tx.jobApplication.count({ where: { jobPostingId: jobId, status: 'hired' } });
    if (hired >= quota) {
      await tx.jobPosting.updateMany({
        where: { id: jobId, status: 'published' },
        data: { status: 'closed', closedReason: 'quota', closedAt: new Date() },
      });
    }
  }
}
