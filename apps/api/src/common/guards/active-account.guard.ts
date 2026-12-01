import { CanActivate, ExecutionContext, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../app-exception';
import { IS_PUBLIC } from '../decorators';
import { readSecret } from '../../modules/auth/two-factor.service';
import type { AccessPayload } from './jwt-auth.guard';

interface CachedUser {
  id: bigint;
  role: UserRole;
  name: string;
  status: UserStatus;
  twoFactorMissing: boolean;
  mustChangePassword: boolean;
  cachedAt: number;
}

const TTL_MS = 60_000;

// Status akun di-cache 60 detik; suspend memanggil invalidate() agar efeknya langsung.
@Injectable()
export class ActiveAccountGuard implements CanActivate {
  private static cache = new Map<string, CachedUser>();

  static invalidate(userId: bigint) {
    ActiveAccountGuard.cache.delete(userId.toString());
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;

    const req = ctx.switchToHttp().getRequest();
    const payload: AccessPayload | undefined = req.tokenPayload;
    if (!payload) throw new UnauthorizedException();

    let user = ActiveAccountGuard.cache.get(payload.sub);
    if (!user || Date.now() - user.cachedAt > TTL_MS) {
      const row = await this.prisma.user.findFirst({
        where: { id: BigInt(payload.sub), deletedAt: null },
        select: { id: true, role: true, name: true, status: true, twoFactorSecret: true, mustChangePassword: true },
      });
      if (!row) throw new UnauthorizedException();
      const { twoFactorSecret, ...rest } = row;
      user = { ...rest, twoFactorMissing: row.role === 'super_admin' && !readSecret(twoFactorSecret)?.confirmed, cachedAt: Date.now() };
      ActiveAccountGuard.cache.set(payload.sub, user);
    }
    if (user.status !== 'active') {
      throw new AppException('ACCOUNT_NOT_ACTIVE', 'Akun Anda tidak aktif.', HttpStatus.FORBIDDEN);
    }
    const authRoute = String(req.originalUrl ?? req.url).startsWith('/api/v1/auth/');
    // Sandi dibuat admin (aktivasi manual): akun hanya bisa dipakai setelah alumni menggantinya sendiri.
    if (user.mustChangePassword && !authRoute) {
      throw new AppException('PASSWORD_CHANGE_REQUIRED', 'Ganti kata sandi sementara dari admin sebelum memakai akun.', HttpStatus.FORBIDDEN);
    }
    if (user.twoFactorMissing && !authRoute) {
      throw new AppException('TWO_FACTOR_REQUIRED', 'Aktifkan autentikasi dua langkah sebelum memakai akun super admin.', HttpStatus.FORBIDDEN);
    }
    req.user = { id: user.id, role: user.role, name: user.name, ...(payload.imp ? { impersonatorId: BigInt(payload.imp) } : {}) };
    return true;
  }
}
