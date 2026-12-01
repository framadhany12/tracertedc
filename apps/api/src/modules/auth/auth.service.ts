import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import type { MeResponse } from '@tracer/shared';
import * as argon2 from 'argon2';
import { randomBytes, randomUUID } from 'crypto';
import { AppException } from '../../common/app-exception';
import type { RequestMeta } from '../../common/decorators';
import { isUniversityScope } from '../../common/admin-scope';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TracerService } from '../tracer/tracer.service';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

import { sha256 } from '../../infra/crypto';
import { readSecret, TwoFactorService } from './two-factor.service';

export { sha256 };

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly tracer: TracerService,
    private readonly audit: AuditService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  async login(identifier: string, password: string, meta: RequestMeta) {
    const user = await this.prisma.user.findFirst({
      where: { deletedAt: null, OR: [{ username: identifier }, { email: identifier.toLowerCase() }] },
    });
    // Pesan sama untuk user tidak ada & password salah agar NIM/email terdaftar tidak bocor.
    const invalid = () =>
      new AppException('INVALID_CREDENTIALS', 'NIM/email atau kata sandi salah.', HttpStatus.UNAUTHORIZED);
    if (!user) throw invalid();

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppException(
        'ACCOUNT_LOCKED',
        'Terlalu banyak percobaan gagal. Akun dikunci sementara.',
        HttpStatus.FORBIDDEN,
        { lockedUntil: user.lockedUntil.toISOString() },
      );
    }

    const ok = user.password ? await argon2.verify(user.password, password) : false;
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data:
          failed >= MAX_FAILED_LOGINS
            ? { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
            : { failedLoginCount: failed },
      });
      throw invalid();
    }

    if (user.status === 'pending_activation') {
      throw new AppException(
        'ACCOUNT_NOT_ACTIVE',
        'Akun belum diaktifkan. Buka tautan aktivasi yang dikirim kampus ke email Anda, atau hubungi admin tracer.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (user.status === 'suspended') {
      throw new AppException('ACCOUNT_NOT_ACTIVE', 'Akun dinonaktifkan. Hubungi admin kampus.', HttpStatus.FORBIDDEN);
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });

    // Password benar tapi 2FA aktif: kembalikan tantangan berumur 5 menit, bukan token sesi.
    if (readSecret(user.twoFactorSecret)?.confirmed) {
      const challenge = this.jwt.sign({ sub: user.id.toString(), purpose: '2fa' }, { expiresIn: '5m' });
      return { twoFactorRequired: true as const, challenge };
    }
    return this.completeLogin(user, meta);
  }

  async loginTwoFactor(challenge: string, code: string, meta: RequestMeta) {
    let payload: { sub: string; purpose?: string };
    try {
      payload = this.jwt.verify(challenge);
    } catch {
      throw new AppException('TOKEN_EXPIRED', 'Waktu verifikasi habis. Masuk ulang.', HttpStatus.UNAUTHORIZED);
    }
    if (payload.purpose !== '2fa') throw new UnauthorizedException();
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: BigInt(payload.sub) } });
    if (!this.twoFactor.check(user.twoFactorSecret, code)) {
      throw new AppException('INVALID_CREDENTIALS', 'Kode autentikasi salah.', HttpStatus.UNAUTHORIZED);
    }
    return this.completeLogin(user, meta);
  }

  private async completeLogin(user: User, meta: RequestMeta) {
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    if (user.role === 'super_admin' || user.role === 'admin_tracer') {
      await this.audit.log({ userId: user.id, action: 'auth.login', subjectType: 'user', subjectId: user.id, meta });
    }

    return this.startSession(user, meta);
  }

  /** `impersonation`: sesi "login as" (penanda di token + batas waktu tetap). */
  async startSession(user: Pick<User, 'id' | 'role'>, meta: RequestMeta, impersonation?: { impersonatorId: bigint; expiresAt: Date }) {
    const tokens = await this.issue(user, randomUUID(), meta, impersonation);
    return { twoFactorRequired: false as const, tokens, me: await this.me(user.id, impersonation?.impersonatorId) };
  }

  private async issue(user: Pick<User, 'id' | 'role'>, familyId: string, meta: RequestMeta, impersonation?: { impersonatorId: bigint; expiresAt: Date }): Promise<IssuedTokens> {
    const ttlDays = Number(this.config.get('REFRESH_TOKEN_TTL_DAYS', 7));
    const refreshToken = randomBytes(64).toString('hex');
    const refreshExpiresAt = impersonation?.expiresAt ?? new Date(Date.now() + ttlDays * 86_400_000);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        familyId,
        expiresAt: refreshExpiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        impersonatorId: impersonation?.impersonatorId ?? null,
      },
    });
    const accessToken = this.jwt.sign({ sub: user.id.toString(), role: user.role, ...(impersonation ? { imp: impersonation.impersonatorId.toString() } : {}) });
    return { accessToken, refreshToken, refreshExpiresAt };
  }

  /** Rotasi: token lama dicabut tiap dipakai. Token yang sudah dicabut dipakai lagi = dicuri, cabut semua. */
  async refresh(refreshToken: string | undefined, meta: RequestMeta) {
    if (!refreshToken) throw new UnauthorizedException();
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!row) throw new UnauthorizedException();

    if (row.revokedAt) {
      await this.revokeAll(row.userId);
      throw new UnauthorizedException();
    }
    if (row.expiresAt < new Date() || row.user.status !== 'active' || row.user.deletedAt) {
      throw new UnauthorizedException();
    }
    // Sesi "login as" hanya berlanjut selama akun aslinya masih aktif; batas waktunya tidak diperpanjang.
    let impersonation: { impersonatorId: bigint; expiresAt: Date } | undefined;
    if (row.impersonatorId) {
      const original = await this.prisma.user.findFirst({ where: { id: row.impersonatorId, deletedAt: null, status: 'active' }, select: { id: true } });
      if (!original) throw new UnauthorizedException();
      impersonation = { impersonatorId: row.impersonatorId, expiresAt: row.expiresAt };
    }

    const tokens = await this.issue(row.user, row.familyId, meta, impersonation);
    const replacement = await this.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: sha256(tokens.refreshToken) } });
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date(), replacedBy: replacement.id },
    });
    return { tokens, me: await this.me(row.userId, row.impersonatorId ?? undefined) };
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  revokeAll(userId: bigint) {
    return this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(userId: bigint, impersonatorId?: bigint): Promise<MeResponse> {
    const impersonator = impersonatorId ? await this.prisma.user.findUnique({ where: { id: impersonatorId }, select: { id: true, name: true } }) : null;
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { companyMembership: { include: { company: { select: { status: true, rejectionReason: true } } } } },
    });
    const gate = user.role === 'alumni' ? await this.tracer.accessGate(user.id).catch(() => null) : null;
    const tracerCompleted = gate ? gate.tracer.completed : null;
    return {
      id: user.id.toString(),
      name: user.name,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      consentRequired: user.role === 'alumni' && !(await this.prisma.consent.findFirst({ where: { userId: user.id, type: 'data_processing' }, select: { id: true } })),
      tracerCompleted,
      profileCompleted: gate ? gate.profile.complete : null,
      portalOpen: gate ? gate.open : null,
      companyStatus: user.companyMembership?.company.status ?? null,
      companyRejectionReason: user.companyMembership?.company.rejectionReason ?? null,
      emailVerified: !!user.emailVerifiedAt,
      twoFactorEnabled: !!readSecret(user.twoFactorSecret)?.confirmed,
      twoFactorSetupRequired: user.role === 'super_admin' && !readSecret(user.twoFactorSecret)?.confirmed,
      adminScope:
        user.role === 'super_admin' || user.role === 'admin_tracer'
          ? (await isUniversityScope(this.prisma, { id: user.id, role: user.role, name: user.name })) ? 'universitas' : 'terbatas'
          : null,
      impersonatedBy: impersonator ? { id: impersonator.id.toString(), name: impersonator.name } : null,
    };
  }
}
