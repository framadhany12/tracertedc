import { HttpStatus, Injectable } from '@nestjs/common';
import type { Channel, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { DEFAULT_ALUMNI_PASSWORD } from '../imports/import-rows';
import { AppException, notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { normalizePhone, randomToken, sha256 } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MessagingService } from '../messaging/messaging.service';
import { SettingsService } from '../settings/settings.service';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';

export const CONSENT_VERSION = '2026.1';
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
const webUrl = () => process.env.WEB_URL ?? 'http://localhost:5173';

export interface ActivationInput {
  password: string;
  email?: string;
  phone?: string;
  emailCode?: string;
  phoneCode?: string;
  consent: boolean;
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly otp: OtpService,
  ) {}

  assertPassword(password: string) {
    if (!PASSWORD_RULE.test(password)) {
      throw new AppException('VALIDATION_FAILED', 'Kata sandi minimal 8 karakter dan memuat huruf serta angka.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  // ------------------------------------------------------------ B3: generate & kirim

  private async newActivation(userId: bigint, tx: Prisma.TransactionClient | PrismaService) {
    const days = Number(await this.settings.get('auth.activation_ttl_days', 7));
    await tx.accountActivation.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const token = randomToken();
    await tx.accountActivation.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + days * 86_400_000) } });
    return token;
  }

  private async sendActivation(user: { id: bigint; name: string; email: string | null; phone: string | null }, token: string, channels: Channel[], tx: Prisma.TransactionClient | PrismaService) {
    const vars = { nama: user.name, tautan: `${webUrl()}/aktivasi/${token}` };
    for (const channel of channels) {
      await this.messaging.send(
        { userId: user.id, channel, purpose: 'activation', recipient: channel === 'email' ? user.email : user.phone, templateCode: 'activation', vars },
        tx,
      );
    }
  }

  /**
   * Idempoten: tidak pernah membuat akun ganda. Akun yang sudah ada tetapi belum diaktivasi
   * mendapat tautan baru (token lama dibatalkan); akun aktif dilewati.
   */
  async generate(admin: AuthUser, alumniIds: bigint[], channels: Channel[], meta: RequestMeta) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    const targets = await this.prisma.alumni.findMany({
      where: { id: { in: alumniIds }, deletedAt: null, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      include: { user: true },
    });
    let created = 0;
    let resent = 0;
    let skipped = alumniIds.length - targets.length;
    for (const a of targets) {
      if (a.user) {
        if (a.user.status !== 'pending_activation') {
          skipped++;
          continue;
        }
        const user = a.user;
        await this.prisma.$transaction(async (tx) => {
          const token = await this.newActivation(user.id, tx);
          await this.sendActivation(user, token, channels, tx);
        });
        resent++;
        continue;
      }
      // Email unik di tabel users: alumni dengan email yang sudah dipakai akun lain tetap dibuatkan akun tanpa email.
      const emailTaken = a.email ? await this.prisma.user.findUnique({ where: { email: a.email } }) : null;
      await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: a.name,
            username: a.nim,
            email: emailTaken ? null : a.email,
            phone: a.phone,
            role: 'alumni',
            status: 'pending_activation',
            mustChangePassword: true,
          },
        });
        await tx.alumni.update({ where: { id: a.id }, data: { userId: user.id } });
        const token = await this.newActivation(user.id, tx);
        await this.sendActivation(user, token, channels, tx);
      });
      created++;
    }
    await this.audit.log({ userId: admin.id, action: 'accounts.generate', newValues: { created, resent, skipped, channels }, meta });
    return { created, resent, skipped };
  }

  /** Kirim ulang membatalkan token lama. Akun yang sudah aktif dilewati. */
  async resend(admin: AuthUser, alumniIds: bigint[], channels: Channel[], meta: RequestMeta) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    const targets = await this.prisma.alumni.findMany({
      where: { id: { in: alumniIds }, deletedAt: null, user: { status: 'pending_activation' }, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      include: { user: true },
    });
    for (const a of targets) {
      await this.prisma.$transaction(async (tx) => {
        const token = await this.newActivation(a.user!.id, tx);
        await this.sendActivation(a.user!, token, channels, tx);
      });
    }
    await this.audit.log({ userId: admin.id, action: 'accounts.resend', newValues: { sent: targets.length, channels }, meta });
    return { sent: targets.length, skipped: alumniIds.length - targets.length };
  }

  /**
   * Hapus alumni terpilih (soft delete). Akun loginnya ikut dinonaktifkan dan sesinya dicabut.
   * Impor ulang NIM yang sama memulihkan alumni & akunnya (lihat ImportsService.confirm).
   */
  async deleteAlumni(admin: AuthUser, alumniIds: bigint[], meta: RequestMeta) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    const targets = await this.prisma.alumni.findMany({
      where: { id: { in: alumniIds }, deletedAt: null, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      select: { id: true, nim: true, name: true, userId: true },
    });
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const a of targets) {
        await tx.alumni.update({ where: { id: a.id }, data: { deletedAt: now, talentVisible: false, openToWork: false } });
        if (a.userId) {
          await tx.user.update({ where: { id: a.userId }, data: { deletedAt: now, status: 'suspended' } });
          await tx.refreshToken.updateMany({ where: { userId: a.userId, revokedAt: null }, data: { revokedAt: now } });
          await tx.accountActivation.updateMany({ where: { userId: a.userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
        }
      }
    });
    targets.forEach((a) => a.userId && ActiveAccountGuard.invalidate(a.userId));
    await this.audit.log({ userId: admin.id, action: 'alumni.delete', newValues: { deleted: targets.map((a) => ({ id: a.id.toString(), nim: a.nim, name: a.name })) }, meta });
    return { deleted: targets.length, skipped: alumniIds.length - targets.length };
  }

  /**
   * Aktivasi manual bila tautan email/WA tidak sampai: admin menetapkan sandi sementara,
   * akun langsung aktif, dan alumni wajib menggantinya (serta menyetujui UU PDP) saat pertama masuk.
   */
  async manualActivate(admin: AuthUser, alumniId: bigint, password: string, meta: RequestMeta) {
    this.assertPassword(password);
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    const a = await this.prisma.alumni.findFirst({
      where: { id: alumniId, deletedAt: null, ...(scope ? { studyProgramId: { in: scope } } : {}) },
      include: { user: true },
    });
    if (!a) throw notFound('Alumni');
    if (a.user?.status === 'suspended') throw new AppException('CONFLICT', 'Akun ini disuspend. Aktifkan lewat super admin lebih dulu.', HttpStatus.CONFLICT);
    const hash = await argon2.hash(password);
    const now = new Date();
    const user = await this.prisma.$transaction(async (tx) => {
      let userId = a.user?.id;
      if (!userId) {
        const emailTaken = a.email ? await tx.user.findUnique({ where: { email: a.email } }) : null;
        const created = await tx.user.create({
          data: { name: a.name, username: a.nim, email: emailTaken ? null : a.email, phone: a.phone, role: 'alumni', status: 'pending_activation' },
        });
        await tx.alumni.update({ where: { id: a.id }, data: { userId: created.id } });
        userId = created.id;
      }
      await tx.accountActivation.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      return tx.user.update({ where: { id: userId }, data: { password: hash, status: 'active', mustChangePassword: true, failedLoginCount: 0, lockedUntil: null } });
    });
    ActiveAccountGuard.invalidate(user.id);
    await this.audit.log({ userId: admin.id, action: 'accounts.manual_activate', subjectType: 'user', subjectId: user.id, newValues: { alumniId: a.id.toString(), nim: a.nim, created: !a.user }, meta });
    return { username: user.username, mustChangePassword: true };
  }

  /** Ganti sandi oleh pemilik akun. Persetujuan UU PDP direkam bila belum ada (alumni hasil aktivasi manual). */
  async changePassword(userId: bigint, current: string, next: string, consent: boolean | undefined, meta: RequestMeta) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.password || !(await argon2.verify(user.password, current))) {
      throw new AppException('VALIDATION_FAILED', 'Kata sandi saat ini salah.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    this.assertPassword(next);
    if (next === current) throw new AppException('VALIDATION_FAILED', 'Kata sandi baru harus berbeda dari yang lama.', HttpStatus.UNPROCESSABLE_ENTITY);
    // Sandi awal impor diketahui semua alumni, jadi tidak boleh dipakai sebagai sandi pribadi.
    if (next.toLowerCase() === DEFAULT_ALUMNI_PASSWORD) {
      throw new AppException('VALIDATION_FAILED', 'Sandi awal bawaan tidak boleh dipakai lagi. Buat sandi pribadi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const needsConsent = user.role === 'alumni' && !(await this.prisma.consent.findFirst({ where: { userId, type: 'data_processing' } }));
    if (needsConsent && !consent) {
      throw new AppException('VALIDATION_FAILED', 'Setujui pernyataan pemrosesan data pribadi untuk melanjutkan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { password: await argon2.hash(next), mustChangePassword: false } });
      if (needsConsent) {
        await tx.consent.create({ data: { userId, type: 'data_processing', textVersion: CONSENT_VERSION, agreedAt: new Date(), ipAddress: meta.ip ?? null } });
      }
    });
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({ userId, action: 'auth.password_change', subjectType: 'user', subjectId: userId, meta });
    return { ok: true };
  }

  // ------------------------------------------------------------ B4: aktivasi

  private async activationByToken(token: string) {
    const row = await this.prisma.accountActivation.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: { include: { alumni: { include: { studyProgram: true } } } } },
    });
    if (!row || row.usedAt || row.revokedAt || row.expiresAt < new Date() || row.user.status !== 'pending_activation') {
      throw new AppException('TOKEN_EXPIRED', 'Tautan aktivasi sudah kedaluwarsa atau sudah dipakai.', HttpStatus.GONE);
    }
    return row;
  }

  async activationInfo(token: string) {
    const { user } = await this.activationByToken(token);
    return {
      name: user.name,
      nim: user.username,
      email: user.email,
      phone: user.phone,
      studyProgram: user.alumni ? `${user.alumni.studyProgram.level} ${user.alumni.studyProgram.name}` : null,
      consentVersion: CONSENT_VERSION,
    };
  }

  async sendActivationOtp(token: string, channel: Channel, target: string) {
    const { user } = await this.activationByToken(token);
    const normalized = channel === 'whatsapp' ? normalizePhone(target) : target.trim().toLowerCase();
    if (!normalized) throw new AppException('VALIDATION_FAILED', 'Nomor HP tidak valid.', HttpStatus.UNPROCESSABLE_ENTITY);
    await this.otp.send(user, channel, normalized);
    return { target: normalized };
  }

  /** Kontak yang diubah wajib diverifikasi OTP; kontak dari data kampus dianggap sudah benar. */
  async activate(token: string, input: ActivationInput, meta: RequestMeta) {
    const row = await this.activationByToken(token);
    const user = row.user;
    this.assertPassword(input.password);
    if (!input.consent) {
      throw new AppException('VALIDATION_FAILED', 'Setujui pernyataan pemrosesan data pribadi untuk melanjutkan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const email = input.email?.trim().toLowerCase() || user.email;
    const phone = input.phone ? normalizePhone(input.phone) : user.phone;
    if (input.phone && !phone) throw new AppException('VALIDATION_FAILED', 'Nomor HP tidak valid.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (!email && !phone) throw new AppException('VALIDATION_FAILED', 'Isi minimal email atau nomor HP.', HttpStatus.UNPROCESSABLE_ENTITY);

    if (email && email !== user.email) {
      if (await this.prisma.user.findFirst({ where: { email, id: { not: user.id } } })) {
        throw new AppException('CONFLICT', 'Email ini sudah dipakai akun lain.', HttpStatus.CONFLICT);
      }
      await this.otp.verify(user.id, 'email', email, input.emailCode ?? '');
    }
    if (phone && phone !== user.phone) await this.otp.verify(user.id, 'whatsapp', phone, input.phoneCode ?? '');

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          password: await argon2.hash(input.password),
          status: 'active',
          mustChangePassword: false,
          email,
          phone,
          emailVerifiedAt: email ? now : null,
          phoneVerifiedAt: phone ? now : null,
        },
      });
      // Kontak terverifikasi alumni menang atas data dari impor ulang.
      if (user.alumni) {
        await tx.alumni.update({ where: { id: user.alumni.id }, data: { email, phone, contactMissing: !email && !phone } });
      }
      await tx.consent.create({ data: { userId: user.id, type: 'data_processing', textVersion: CONSENT_VERSION, agreedAt: now, ipAddress: meta.ip } });
      await tx.accountActivation.update({ where: { id: row.id }, data: { usedAt: now } });
    });
    ActiveAccountGuard.invalidate(user.id);
    return this.auth.startSession(user, meta);
  }

  // ------------------------------------------------------------ B5: lupa password

  /** Respons selalu sama agar NIM/email terdaftar tidak bocor. */
  async forgot(identifier: string) {
    const id = identifier.trim();
    const user = await this.prisma.user.findFirst({ where: { deletedAt: null, OR: [{ username: id }, { email: id.toLowerCase() }] } });
    if (user && user.status === 'pending_activation' && user.role === 'alumni') {
      const token = await this.newActivation(user.id, this.prisma);
      await this.sendActivation(user, token, user.email ? ['email'] : ['whatsapp'], this.prisma);
    } else if (user && user.status === 'active') {
      const token = randomToken();
      await this.prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3_600_000) } });
      const channel: Channel = user.email ? 'email' : 'whatsapp';
      await this.messaging.send({
        userId: user.id,
        channel,
        purpose: 'password_reset',
        recipient: channel === 'email' ? user.email : user.phone,
        templateCode: 'password_reset',
        vars: { nama: user.name, tautan: `${webUrl()}/reset-sandi/${token}` },
      });
    }
    return { message: 'Jika data cocok, tautan sudah dikirim ke email atau WhatsApp yang terdaftar.' };
  }

  private async resetByToken(token: string) {
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new AppException('TOKEN_EXPIRED', 'Tautan reset sudah kedaluwarsa. Minta tautan baru.', HttpStatus.GONE);
    }
    return row;
  }

  async checkReset(token: string) {
    const row = await this.resetByToken(token);
    return { name: row.user.name };
  }

  async reset(token: string, password: string) {
    const row = await this.resetByToken(token);
    this.assertPassword(password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { password: await argon2.hash(password), failedLoginCount: 0, lockedUntil: null } }),
      this.prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { message: 'Kata sandi diperbarui. Masuk dengan kata sandi baru.' };
  }

  // ------------------------------------------------------------ D1: verifikasi email perusahaan

  async sendEmployerVerification(userId: bigint) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { alreadyVerified: true };
    const recent = await this.prisma.accountActivation.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
    if (recent >= 3) throw new AppException('RATE_LIMITED', 'Tautan sudah terlalu sering diminta. Coba lagi dalam satu jam.', HttpStatus.TOO_MANY_REQUESTS);
    const token = await this.newActivation(userId, this.prisma);
    await this.messaging.send({
      userId,
      channel: 'email',
      purpose: 'activation',
      recipient: user.email,
      templateCode: 'employer_verify',
      vars: { nama: user.name, tautan: `${webUrl()}/verifikasi-email/${token}` },
    });
    return { alreadyVerified: false };
  }

  async verifyEmployerEmail(token: string) {
    const row = await this.prisma.accountActivation.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!row || row.usedAt || row.revokedAt || row.expiresAt < new Date() || row.user.role !== 'employer') {
      throw new AppException('TOKEN_EXPIRED', 'Tautan verifikasi sudah kedaluwarsa. Minta tautan baru dari halaman perusahaan.', HttpStatus.GONE);
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } }),
      this.prisma.accountActivation.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);
    return { message: 'Email terverifikasi.' };
  }

  // ------------------------------------------------------------ admin: daftar alumni

  async listAlumni(admin: AuthUser, f: { q?: string; studyProgramId?: bigint; graduationYear?: number; account?: string; contactMissing?: boolean; importBatchId?: bigint; page?: number }) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    if (f.studyProgramId && scope && !scope.includes(f.studyProgramId)) throw notFound('Prodi');
    const where: Prisma.AlumniWhereInput = {
      deletedAt: null,
      studyProgramId: f.studyProgramId ?? (scope ? { in: scope } : undefined),
      graduationYear: f.graduationYear,
      importBatchId: f.importBatchId,
      contactMissing: f.contactMissing || undefined,
      ...(f.q ? { OR: [{ nim: { contains: f.q } }, { name: { contains: f.q } }] } : {}),
      ...(f.account === 'none' ? { userId: null } : f.account === 'pending' ? { user: { status: 'pending_activation' } } : f.account === 'active' ? { user: { status: 'active' } } : {}),
    };
    const page = Math.max(1, f.page ?? 1);
    const [items, total] = await Promise.all([
      this.prisma.alumni.findMany({
        where,
        select: {
          id: true,
          nim: true,
          name: true,
          email: true,
          phone: true,
          graduationYear: true,
          contactMissing: true,
          studyProgram: { select: { name: true, level: true } },
          user: { select: { status: true, lastLoginAt: true, outboundMessages: { where: { purpose: 'activation' }, orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, channel: true, errorMessage: true, createdAt: true } } } },
        },
        orderBy: [{ graduationYear: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * 50,
        take: 50,
      }),
      this.prisma.alumni.count({ where }),
    ]);
    return { items, total, page, pageSize: 50 };
  }

  /** "Gagal terkirim" di dasbor (B3 jalur gagal). */
  async failedDeliveries(admin: AuthUser) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    return this.prisma.outboundMessage.findMany({
      where: { status: 'failed', user: { alumni: scope ? { studyProgramId: { in: scope } } : { isNot: null } } },
      select: { id: true, channel: true, purpose: true, recipient: true, errorMessage: true, createdAt: true, user: { select: { name: true, alumni: { select: { id: true, nim: true } } } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
