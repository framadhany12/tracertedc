import { HttpStatus, Injectable } from '@nestjs/common';
import type { CompanyStatus, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AccountsService } from '../auth/accounts.service';
import { AuthService } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface RegisterInput {
  picName: string;
  email: string;
  phone?: string;
  password: string;
  companyName: string;
  nib?: string;
}

export type CompanyProfileInput = Partial<
  Pick<Prisma.CompanyUpdateInput, 'name' | 'industry' | 'nib' | 'npwp' | 'address' | 'city' | 'province' | 'website' | 'description'>
>;

const REQUIRED_FOR_SUBMIT = ['name', 'industry', 'nib', 'address', 'city', 'province'] as const;

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly accounts: AccountsService,
  ) {}

  async register(input: RegisterInput) {
    const email = input.email.toLowerCase();
    if (input.nib) {
      const taken = await this.prisma.company.findUnique({ where: { nib: input.nib } });
      if (taken) {
        throw new AppException(
          'NIB_TAKEN',
          'NIB ini sudah terdaftar. Minta pemilik akun perusahaan menambahkan Anda sebagai rekruter.',
          HttpStatus.CONFLICT,
        );
      }
    }
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new AppException('CONFLICT', 'Email ini sudah dipakai akun lain.', HttpStatus.CONFLICT);
    }

    const password = await argon2.hash(input.password);
    // Akun bisa masuk untuk melengkapi profil, tetapi pengajuan verifikasi menunggu email terverifikasi.
    const userId = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.picName, email, phone: input.phone, password, role: 'employer', status: 'active' },
      });
      const company = await tx.company.create({ data: { name: input.companyName, nib: input.nib || null, status: 'draft' } });
      await tx.companyUser.create({ data: { companyId: company.id, userId: user.id, role: 'owner' } });
      return user.id;
    });
    await this.accounts.sendEmployerVerification(userId);
    return this.auth.me(userId);
  }

  private async membership(userId: bigint) {
    const member = await this.prisma.companyUser.findUnique({ where: { userId }, include: { company: true } });
    if (!member || member.company.deletedAt) throw forbidden('Akun ini tidak terhubung ke perusahaan.');
    return member;
  }

  async mine(userId: bigint) {
    const { company, role } = await this.membership(userId);
    const logs = await this.prisma.companyVerificationLog.findMany({
      where: { companyId: company.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const documents = await this.prisma.companyDocument.findMany({ where: { companyId: company.id }, orderBy: { createdAt: 'desc' } });
    const missingForSubmit: string[] = REQUIRED_FOR_SUBMIT.filter((k) => !company[k]);
    if (!documents.some((d) => d.type === 'nib' || d.type === 'akta')) missingForSubmit.push('legal_document');
    return { company, memberRole: role, logs, documents, missingForSubmit };
  }

  async update(userId: bigint, input: CompanyProfileInput) {
    const { company } = await this.membership(userId);
    if (company.status === 'suspended') throw forbidden('Perusahaan sedang disuspend.');
    if (input.nib && input.nib !== company.nib) {
      const taken = await this.prisma.company.findUnique({ where: { nib: input.nib as string } });
      if (taken) throw new AppException('NIB_TAKEN', 'NIB ini sudah dipakai perusahaan lain.', HttpStatus.CONFLICT);
    }
    await this.prisma.company.update({ where: { id: company.id }, data: input });
    return this.mine(userId);
  }

  async submit(userId: bigint) {
    const { company } = await this.membership(userId);
    if (company.status !== 'draft' && company.status !== 'rejected') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Perusahaan ini sedang atau sudah diverifikasi.', HttpStatus.CONFLICT);
    }
    const owner = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!owner.emailVerifiedAt) {
      throw new AppException('EMAIL_NOT_VERIFIED', 'Verifikasi email Anda dulu lewat tautan yang kami kirim.', HttpStatus.FORBIDDEN);
    }
    const missing: string[] = REQUIRED_FOR_SUBMIT.filter((k) => !company[k]);
    if (!(await this.prisma.companyDocument.count({ where: { companyId: company.id, type: { in: ['nib', 'akta'] } } }))) missing.push('legal_document');
    if (missing.length) {
      throw new AppException('VALIDATION_FAILED', 'Lengkapi profil perusahaan sebelum mengajukan verifikasi.', HttpStatus.UNPROCESSABLE_ENTITY, { missing });
    }

    const reviewers = await this.reviewerIds();
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id: company.id }, data: { status: 'pending', rejectionReason: null } });
      await tx.companyVerificationLog.create({
        data: { companyId: company.id, fromStatus: company.status, toStatus: 'pending', actorId: userId },
      });
      await this.notifications.notify(
        reviewers,
        { type: 'company.submitted', title: `${company.name} mengajukan verifikasi`, data: { url: '/admin/perusahaan' } },
        tx,
      );
    });
    return this.mine(userId);
  }

  /** Verifikasi perusahaan hanya oleh admin scope universitas, karena perusahaan tidak terikat prodi. */
  private async reviewerIds() {
    const admins = await this.prisma.user.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        OR: [{ role: 'super_admin' }, { role: 'admin_tracer', adminScopes: { some: { scopeLevel: 'universitas' } } }],
      },
      select: { id: true },
    });
    return admins.map((a) => a.id);
  }

  private async assertReviewer(user: AuthUser) {
    if (!(await isUniversityScope(this.prisma, user))) {
      throw forbidden('Verifikasi perusahaan hanya untuk admin tingkat universitas.');
    }
  }

  async listForAdmin(user: AuthUser, status?: CompanyStatus) {
    await this.assertReviewer(user);
    return this.prisma.company.findMany({
      where: { deletedAt: null, status: status ?? { not: 'draft' } },
      include: {
        members: { include: { user: { select: { name: true, email: true, phone: true } } } },
        documents: true,
        verificationLogs: { include: { actor: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 20 },
        _count: { select: { jobPostings: true } },
      },
      orderBy: { updatedAt: 'asc' },
    });
  }

  async transition(
    user: AuthUser,
    companyId: bigint,
    action: 'approve' | 'reject' | 'suspend' | 'restore',
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    await this.assertReviewer(user);
    const company = await this.prisma.company.findFirst({ where: { id: companyId, deletedAt: null }, include: { members: true } });
    if (!company) throw notFound('Perusahaan');

    const allowed: Record<typeof action, CompanyStatus[]> = {
      approve: ['pending'],
      reject: ['pending'],
      suspend: ['approved'],
      restore: ['suspended'],
    };
    const target: Record<typeof action, CompanyStatus> = {
      approve: 'approved',
      reject: 'rejected',
      suspend: 'suspended',
      restore: 'approved',
    };
    if (!allowed[action].includes(company.status)) {
      throw new AppException('INVALID_STATUS_TRANSITION', `Perusahaan berstatus ${company.status} tidak bisa di-${action}.`, HttpStatus.CONFLICT);
    }
    if ((action === 'reject' || action === 'suspend') && !reason?.trim()) {
      throw new AppException('VALIDATION_FAILED', 'Alasan wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const to = target[action];
    const memberIds = company.members.map((m) => m.userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({
        where: { id: company.id },
        data: {
          status: to,
          rejectionReason: action === 'reject' ? reason : action === 'approve' ? null : company.rejectionReason,
          ...(action === 'approve' ? { verifiedById: user.id, verifiedAt: new Date() } : {}),
        },
      });
      await tx.companyVerificationLog.create({
        data: { companyId: company.id, fromStatus: company.status, toStatus: to, reason, actorId: user.id },
      });
      await this.audit.log(
        { userId: user.id, action: `company.${action}`, subjectType: 'company', subjectId: company.id, oldValues: { status: company.status }, newValues: { status: to, reason }, meta },
        tx,
      );
      if (action === 'suspend') await this.closeJobsOnSuspend(company.id, company.name, tx);

      const titles = {
        approve: 'Perusahaan Anda disetujui. Anda sudah bisa memasang lowongan.',
        reject: 'Verifikasi perusahaan ditolak. Perbaiki data lalu ajukan ulang.',
        suspend: 'Perusahaan Anda disuspend oleh admin kampus.',
        restore: 'Suspend perusahaan Anda sudah dicabut.',
      };
      await this.notifications.notify(memberIds, { type: `company.${action}`, title: titles[action], body: reason, data: { url: '/perusahaan' } }, tx);
    });
    return { status: to };
  }

  private async closeJobsOnSuspend(companyId: bigint, companyName: string, tx: Prisma.TransactionClient) {
    await tx.jobPosting.updateMany({
      where: { companyId, status: 'published' },
      data: { status: 'closed', closedReason: 'company_suspended', closedAt: new Date() },
    });
    const active = await tx.jobApplication.findMany({
      where: { jobPosting: { companyId }, status: { in: ['applied', 'reviewed', 'interview'] } },
      select: { alumni: { select: { userId: true } } },
    });
    const userIds = [...new Set(active.map((a) => a.alumni.userId).filter((id): id is bigint => id !== null))];
    await this.notifications.notify(
      userIds,
      {
        type: 'company.suspended',
        title: `Rekrutmen di ${companyName} dihentikan sementara`,
        body: 'Perusahaan ini sedang ditinjau kampus. Lamaran Anda tidak diproses sampai ada kabar lanjutan.',
        data: { url: '/lamaran' },
      },
      tx,
    );
  }
}
