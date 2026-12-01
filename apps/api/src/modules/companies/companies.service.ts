import { HttpStatus, Injectable } from '@nestjs/common';
import type { CompanyStatus, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AccountsService } from '../auth/accounts.service';
import { AuthService } from '../auth/auth.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface CompanyAccountInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
}

export interface AdminCompanyInput {
  name: string;
  industry?: string;
  npwp?: string;
  address?: string;
  city?: string;
  province?: string;
  website?: string;
  description?: string;
  contactName?: string;
  contactPosition?: string;
  contactEmail?: string;
  contactPhone?: string;
  studyProgramIds?: bigint[];
  account?: CompanyAccountInput;
}

export interface RegisterInput {
  picName: string;
  email: string;
  phone?: string;
  password: string;
  companyName: string;
}

export type CompanyProfileInput = Partial<
  Pick<
    Prisma.CompanyUpdateInput,
    | 'name'
    | 'industry'
    | 'npwp'
    | 'address'
    | 'city'
    | 'province'
    | 'website'
    | 'description'
    | 'contactName'
    | 'contactPosition'
    | 'contactEmail'
    | 'contactPhone'
  >
> & { studyProgramIds?: bigint[] };

// NIB dan dokumen legalitas tidak lagi diwajibkan; yang dibutuhkan kampus adalah kontak korespondensi dan prodi yang dicari.
const REQUIRED_FOR_SUBMIT = ['name', 'industry', 'address', 'city', 'province', 'contactName', 'contactPhone'] as const;

const studyProgramsInclude = {
  studyPrograms: { include: { studyProgram: { select: { id: true, name: true, level: true } } } },
} satisfies Prisma.CompanyInclude;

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
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new AppException('CONFLICT', 'Email ini sudah dipakai akun lain.', HttpStatus.CONFLICT);
    }

    const password = await argon2.hash(input.password);
    // Akun bisa masuk untuk melengkapi profil, tetapi pengajuan verifikasi menunggu email terverifikasi.
    const userId = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.picName, email, phone: input.phone, password, role: 'employer', status: 'active' },
      });
      // Pemilik akun jadi kontak korespondensi awal; bisa diganti di profil perusahaan.
      const company = await tx.company.create({
        data: { name: input.companyName, status: 'draft', contactName: input.picName, contactEmail: email, contactPhone: input.phone },
      });
      await tx.companyUser.create({ data: { companyId: company.id, userId: user.id, role: 'owner' } });
      return user.id;
    });
    await this.accounts.sendEmployerVerification(userId);
    return this.auth.me(userId);
  }

  async membership(userId: bigint) {
    const member = await this.prisma.companyUser.findUnique({ where: { userId }, include: { company: { include: studyProgramsInclude } } });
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
    const missingForSubmit = this.missingFields(company);
    return { company, memberRole: role, logs, documents, missingForSubmit };
  }

  async update(userId: bigint, input: CompanyProfileInput) {
    const { company } = await this.membership(userId);
    if (company.status === 'suspended') throw forbidden('Perusahaan sedang disuspend.');
    const { studyProgramIds, ...fields } = input;
    const programIds = studyProgramIds ? [...new Set(studyProgramIds.map(String))].map(BigInt) : undefined;
    if (programIds?.length) {
      const found = await this.prisma.studyProgram.count({ where: { id: { in: programIds }, isActive: true, deletedAt: null } });
      if (found !== programIds.length) {
        throw new AppException('VALIDATION_FAILED', 'Ada prodi yang tidak ditemukan atau sudah tidak aktif.', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id: company.id }, data: fields });
      if (programIds) {
        await tx.companyStudyProgram.deleteMany({ where: { companyId: company.id } });
        if (programIds.length) {
          await tx.companyStudyProgram.createMany({ data: programIds.map((studyProgramId) => ({ companyId: company.id, studyProgramId })) });
        }
      }
    });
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
    const missing = this.missingFields(company);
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

  private missingFields(company: { studyPrograms: unknown[] } & Record<(typeof REQUIRED_FOR_SUBMIT)[number], string | null>) {
    const missing: string[] = REQUIRED_FOR_SUBMIT.filter((k) => !company[k]?.trim());
    if (!company.studyPrograms.length) missing.push('studyPrograms');
    return missing;
  }

  /** Verifikasi perusahaan hanya oleh admin scope universitas, karena perusahaan tidak terikat prodi. */
  async reviewerIds() {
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

  async assertReviewer(user: AuthUser) {
    if (!(await isUniversityScope(this.prisma, user))) {
      throw forbidden('Verifikasi perusahaan hanya untuk admin tingkat universitas.');
    }
  }

  // ------------------------------------------------------------ admin: input perusahaan langsung

  /**
   * Admin mendaftarkan perusahaan mitra sendiri (mis. dari MoU atau kunjungan). Data dari admin dianggap terverifikasi,
   * jadi perusahaan langsung berstatus approved. Akun login opsional; bisa dibuat sekarang atau belakangan.
   */
  async adminCreate(user: AuthUser, input: AdminCompanyInput, meta: RequestMeta) {
    await this.assertReviewer(user);
    const { account, studyProgramIds = [], ...profile } = input;
    const programIds = await this.validPrograms(studyProgramIds);
    if (account) await this.assertAccountFree(account.email);
    const hash = account ? await argon2.hash(account.password) : null;
    const now = new Date();

    const company = await this.prisma.$transaction(async (tx) => {
      const c = await tx.company.create({
        data: {
          ...profile,
          // Tanpa kontak eksplisit, PIC akun jadi kontak korespondensi.
          contactName: profile.contactName ?? account?.name ?? null,
          contactEmail: profile.contactEmail ?? account?.email ?? null,
          contactPhone: profile.contactPhone ?? account?.phone ?? null,
          status: 'approved',
          verifiedById: user.id,
          verifiedAt: now,
          studyPrograms: { create: programIds.map((studyProgramId) => ({ studyProgramId })) },
        },
      });
      await tx.companyVerificationLog.create({
        data: { companyId: c.id, fromStatus: null, toStatus: 'approved', reason: 'Didaftarkan langsung oleh admin kampus.', actorId: user.id },
      });
      if (account) await this.createOwner(tx, c.id, account, hash!, now);
      await this.audit.log(
        { userId: user.id, action: 'company.admin_create', subjectType: 'company', subjectId: c.id, newValues: { name: c.name, withAccount: !!account }, meta },
        tx,
      );
      return c;
    });
    return { id: company.id, name: company.name, account: account ? { email: account.email.toLowerCase(), mustChangePassword: true } : null };
  }

  /** Buat akun login untuk perusahaan yang didaftarkan admin tanpa akun. */
  async adminCreateAccount(user: AuthUser, companyId: bigint, account: CompanyAccountInput, meta: RequestMeta) {
    await this.assertReviewer(user);
    const company = await this.prisma.company.findFirst({ where: { id: companyId, deletedAt: null }, include: { _count: { select: { members: true } } } });
    if (!company) throw notFound('Perusahaan');
    if (company._count.members > 0) {
      throw new AppException('CONFLICT', 'Perusahaan ini sudah punya akun. Minta pemilik akun memakai "Lupa sandi" bila tidak bisa masuk.', HttpStatus.CONFLICT);
    }
    await this.assertAccountFree(account.email);
    const hash = await argon2.hash(account.password);
    await this.prisma.$transaction(async (tx) => {
      await this.createOwner(tx, companyId, account, hash, new Date());
      await this.audit.log({ userId: user.id, action: 'company.admin_create_account', subjectType: 'company', subjectId: companyId, newValues: { email: account.email.toLowerCase() }, meta }, tx);
    });
    return { email: account.email.toLowerCase(), mustChangePassword: true };
  }

  /**
   * Admin (universitas) / super admin mereset sandi akun perusahaan, mis. pemilik lupa sandi dan tidak bisa memakai email.
   * Sandi baru bersifat sementara: wajib diganti saat masuk. Semua sesi dan tautan reset/aktivasi lama dicabut.
   * Akun yang dikunci karena salah sandi dibuka kembali; status perusahaan (mis. disuspend) tidak berubah.
   */
  async adminResetMemberPassword(user: AuthUser, companyId: bigint, userId: bigint, password: string, meta: RequestMeta) {
    await this.assertReviewer(user);
    const member = await this.prisma.companyUser.findFirst({
      where: { companyId, userId, company: { deletedAt: null }, user: { deletedAt: null } },
      include: { user: { select: { email: true, status: true } } },
    });
    if (!member) throw notFound('Akun perusahaan');
    const hash = await argon2.hash(password);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: hash,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
          ...(member.user.status === 'pending_activation' ? { status: 'active' as const, emailVerifiedAt: now } : {}),
        },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.accountActivation.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
    ]);
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({
      userId: user.id,
      action: 'company.admin_reset_password',
      subjectType: 'company',
      subjectId: companyId,
      newValues: { memberUserId: userId.toString(), email: member.user.email, mustChangePassword: true },
      meta,
    });
    return { email: member.user.email, mustChangePassword: true };
  }

  /** Sandi sementara dari admin: email dianggap sudah dicek admin, dan sandi wajib diganti saat pertama masuk. */
  private async createOwner(tx: Prisma.TransactionClient, companyId: bigint, a: CompanyAccountInput, hash: string, now: Date) {
    const u = await tx.user.create({
      data: {
        name: a.name,
        email: a.email.toLowerCase(),
        phone: a.phone ?? null,
        password: hash,
        role: 'employer',
        status: 'active',
        emailVerifiedAt: now,
        mustChangePassword: true,
      },
    });
    await tx.companyUser.create({ data: { companyId, userId: u.id, role: 'owner' } });
  }

  private async assertAccountFree(email: string) {
    if (await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } })) {
      throw new AppException('CONFLICT', 'Email akun ini sudah dipakai akun lain.', HttpStatus.CONFLICT);
    }
  }

  private async validPrograms(ids: bigint[]) {
    const unique = [...new Set(ids.map(String))].map(BigInt);
    if (!unique.length) return unique;
    const found = await this.prisma.studyProgram.count({ where: { id: { in: unique }, isActive: true, deletedAt: null } });
    if (found !== unique.length) throw new AppException('VALIDATION_FAILED', 'Ada prodi yang tidak ditemukan atau sudah tidak aktif.', HttpStatus.UNPROCESSABLE_ENTITY);
    return unique;
  }

  async listForAdmin(user: AuthUser, status?: CompanyStatus) {
    await this.assertReviewer(user);
    // Termasuk draf: perusahaan yang sudah mendaftar tetapi belum mengajukan, agar admin bisa memverifikasi manual.
    const rows = await this.prisma.company.findMany({
      where: { deletedAt: null, status },
      include: {
        members: { include: { user: { select: { name: true, email: true, phone: true, emailVerifiedAt: true, createdAt: true } } } },
        documents: true,
        ...studyProgramsInclude,
        verificationLogs: { include: { actor: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 20 },
        _count: { select: { jobPostings: true } },
      },
      orderBy: { updatedAt: 'asc' },
    });
    return rows.map((c) => ({ ...c, missingForSubmit: this.missingFields(c) }));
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
      // Selain menyetujui pengajuan, admin boleh memverifikasi manual perusahaan yang belum/gagal mengajukan.
      approve: ['pending', 'draft', 'rejected'],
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
    const manual = action === 'approve' && company.status !== 'pending';
    if (manual) reason = ['Verifikasi manual oleh admin kampus.', reason?.trim()].filter(Boolean).join(' ');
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
        { userId: user.id, action: `company.${action}`, subjectType: 'company', subjectId: company.id, oldValues: { status: company.status }, newValues: { status: to, reason, manual }, meta },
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
