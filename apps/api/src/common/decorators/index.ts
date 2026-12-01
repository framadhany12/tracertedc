import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import type { Request } from 'express';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

export interface AuthUser {
  id: bigint;
  role: UserRole;
  name: string;
  /** Terisi saat sesi "login as": akun asli yang sedang memakai akun ini. */
  impersonatorId?: bigint;
}

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
  /** Sesi "login as": dicatat di audit sebagai impersonatedBy. */
  impersonatorId?: bigint;
}

export const ReqMeta = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestMeta => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const user = (req as Request & { user?: AuthUser }).user;
  return { ip: req.ip, userAgent: req.headers['user-agent']?.slice(0, 255), ...(user?.impersonatorId ? { impersonatorId: user.impersonatorId } : {}) };
});
