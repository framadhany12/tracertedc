import { HttpStatus, Injectable } from '@nestjs/common';
import type { CooperationStatus, CooperationType, Prisma } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { canTransitionCooperation, OPEN_COOPERATION_STATUSES } from '../../common/state-machines/cooperation';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CompaniesService } from './companies.service';

export interface CooperationInput {
  types: CooperationType[];
  title: string;
  description: string;
  proposedStartDate?: string;
  studyProgramIds?: bigint[];
}

type Decision = 'in_review' | 'accepted' | 'rejected';

const OPEN = [...OPEN_COOPERATION_STATUSES];
/** Pengajuan terbuka per perusahaan dibatasi agar tidak membanjiri antrean admin. */
const MAX_OPEN_PER_COMPANY = 5;

const include = {
  types: { select: { type: true } },
  studyPrograms: { include: { studyProgram: { select: { id: true, name: true, level: true } } } },
  submittedBy: { select: { name: true, email: true } },
  reviewedBy: { select: { name: true } },
} satisfies Prisma.CooperationRequestInclude;

@Injectable()
export class CooperationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companies: CompaniesService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async listMine(userId: bigint) {
    const { company } = await this.companies.membership(userId);
    const requests = await this.prisma.cooperationRequest.findMany({
      where: { companyId: company.id },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return { canSubmit: company.status === 'approved', companyStatus: company.status, requests };
  }

  async create(userId: bigint, input: CooperationInput) {
    const { company } = await this.companies.membership(userId);
    // Sama seperti loker: hanya mitra terverifikasi yang bisa mengajukan kerja sama.
    if (company.status !== 'approved') {
      throw new AppException('COMPANY_NOT_APPROVED', 'Kerja sama bisa diajukan setelah perusahaan diverifikasi admin kampus.', HttpStatus.FORBIDDEN);
    }
    const open = await this.prisma.cooperationRequest.count({ where: { companyId: company.id, status: { in: OPEN } } });
    if (open >= MAX_OPEN_PER_COMPANY) {
      throw new AppException(
        'CONFLICT',
        `Masih ada ${open} pengajuan yang belum diputuskan. Tunggu keputusan atau batalkan salah satunya dulu.`,
        HttpStatus.CONFLICT,
      );
    }

    const programIds = [...new Set((input.studyProgramIds ?? []).map(String))].map(BigInt);
    if (programIds.length) {
      const found = await this.prisma.studyProgram.count({ where: { id: { in: programIds }, isActive: true, deletedAt: null } });
      if (found !== programIds.length) {
        throw new AppException('VALIDATION_FAILED', 'Ada prodi yang tidak ditemukan atau sudah tidak aktif.', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }
    const startDate = input.proposedStartDate ? new Date(input.proposedStartDate) : null;

    const reviewers = await this.companies.reviewerIds();
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.cooperationRequest.create({
        data: {
          companyId: company.id,
          submittedById: userId,
          types: { create: [...new Set(input.types)].map((type) => ({ type })) },
          title: input.title.trim(),
          description: input.description.trim(),
          proposedStartDate: startDate,
          studyPrograms: { create: programIds.map((studyProgramId) => ({ studyProgramId })) },
        },
        include,
      });
      await this.notifications.notify(
        reviewers,
        { type: 'cooperation.submitted', title: `${company.name} mengajukan kerja sama`, body: row.title, data: { url: '/admin/kerja-sama' } },
        tx,
      );
      return row;
    });
    return created;
  }

  async cancel(userId: bigint, id: bigint) {
    const { company } = await this.companies.membership(userId);
    const row = await this.prisma.cooperationRequest.findFirst({ where: { id, companyId: company.id } });
    if (!row) throw notFound('Pengajuan kerja sama');
    if (!canTransitionCooperation(row.status, 'cancelled', 'employer')) {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Pengajuan yang sudah diputuskan tidak bisa dibatalkan.', HttpStatus.CONFLICT);
    }
    // updateMany dengan syarat status mencegah balapan dengan keputusan admin di saat yang sama.
    const { count } = await this.prisma.cooperationRequest.updateMany({ where: { id, status: { in: OPEN } }, data: { status: 'cancelled' } });
    if (!count) throw new AppException('INVALID_STATUS_TRANSITION', 'Status pengajuan baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
    return this.prisma.cooperationRequest.findUniqueOrThrow({ where: { id }, include });
  }

  async listForAdmin(user: AuthUser, status?: CooperationStatus) {
    await this.companies.assertReviewer(user);
    return this.prisma.cooperationRequest.findMany({
      where: { status, company: { deletedAt: null } },
      include: {
        ...include,
        company: {
          select: {
            id: true,
            name: true,
            industry: true,
            city: true,
            province: true,
            status: true,
            contactName: true,
            contactPosition: true,
            contactEmail: true,
            contactPhone: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async decide(user: AuthUser, id: bigint, to: Decision, note: string | undefined, meta: RequestMeta) {
    await this.companies.assertReviewer(user);
    const row = await this.prisma.cooperationRequest.findUnique({ where: { id }, include: { company: { include: { members: true } } } });
    if (!row || row.company.deletedAt) throw notFound('Pengajuan kerja sama');
    if (!canTransitionCooperation(row.status, to, 'admin')) {
      throw new AppException('INVALID_STATUS_TRANSITION', `Pengajuan berstatus ${row.status} tidak bisa diubah ke ${to}.`, HttpStatus.CONFLICT);
    }
    const trimmed = note?.trim() || null;
    if (to === 'rejected' && !trimmed) {
      throw new AppException('VALIDATION_FAILED', 'Alasan penolakan wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const memberIds = row.company.members.map((m) => m.userId);
    const titles: Record<Decision, string> = {
      in_review: `Pengajuan kerja sama "${row.title}" sedang ditinjau kampus`,
      accepted: `Pengajuan kerja sama "${row.title}" diterima`,
      rejected: `Pengajuan kerja sama "${row.title}" belum dapat diterima`,
    };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.cooperationRequest.updateMany({
        where: { id, status: row.status },
        data: {
          status: to,
          responseNote: trimmed ?? row.responseNote,
          ...(to !== 'in_review' ? { reviewedById: user.id, reviewedAt: new Date() } : {}),
        },
      });
      if (!count) throw new AppException('INVALID_STATUS_TRANSITION', 'Status pengajuan baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
      await this.audit.log(
        {
          userId: user.id,
          action: `cooperation.${to}`,
          subjectType: 'cooperation_request',
          subjectId: id,
          oldValues: { status: row.status },
          newValues: { status: to, note: trimmed },
          meta,
        },
        tx,
      );
      await this.notifications.notify(
        memberIds,
        { type: `cooperation.${to}`, title: titles[to], body: trimmed ?? undefined, data: { url: '/perusahaan/kerja-sama' } },
        tx,
      );
    });
    return this.prisma.cooperationRequest.findUniqueOrThrow({ where: { id }, include });
  }
}
