import { HttpStatus, Injectable } from '@nestjs/common';
import { isUniversityScope, scopedStudyProgramIds } from '../../common/admin-scope';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { sha256 } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from './auth.service';

/** Sesi "login as" dibatasi 2 jam sejak dimulai (tidak diperpanjang oleh refresh). */
export const IMPERSONATION_TTL_MS = 2 * 3_600_000;

type TargetCheck = { canImpersonate: boolean; reason: string | null };

/**
 * "Login as" untuk super admin & admin universitas: masuk sebagai akun admin jurusan/prodi untuk melihat
 * aplikasi persis seperti yang mereka lihat. Hanya akun admin bercakupan jurusan/prodi yang boleh dituju.
 * Mulai/selesai dicatat di audit, dan aksi selama sesi dicatat dengan penanda `impersonatedBy`.
 */
@Injectable()
export class ImpersonationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  private async assertActor(actor: AuthUser) {
    if (actor.impersonatorId) throw forbidden('Kembali ke akun Anda sendiri dulu sebelum masuk sebagai akun lain.');
    if (actor.role !== 'super_admin' && actor.role !== 'admin_tracer') throw forbidden();
    if (!(await isUniversityScope(this.prisma, actor))) throw forbidden('Login as hanya untuk super admin dan admin tingkat universitas.');
  }

  private async check(actor: AuthUser, user: { id: bigint; role: string; status: string; mustChangePassword: boolean; name: string }): Promise<TargetCheck> {
    if (user.id === actor.id) return { canImpersonate: false, reason: 'Akun Anda sendiri' };
    if (user.role !== 'admin_tracer') return { canImpersonate: false, reason: 'Bukan akun admin jurusan/prodi' };
    if (user.status !== 'active') return { canImpersonate: false, reason: 'Akun tidak aktif' };
    if (user.mustChangePassword) return { canImpersonate: false, reason: 'Akun belum mengganti sandi sementara' };
    if ((await scopedStudyProgramIds(this.prisma, { id: user.id, role: 'admin_tracer', name: user.name })) === null) {
      return { canImpersonate: false, reason: 'Akun bercakupan universitas' };
    }
    return { canImpersonate: true, reason: null };
  }

  /** Daftar jurusan beserta akun admin jurusan/prodi di dalamnya. */
  async targets(actor: AuthUser) {
    await this.assertActor(actor);
    const [departments, scopes] = await Promise.all([
      this.prisma.department.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, isActive: true } }),
      this.prisma.adminScope.findMany({
        where: { scopeLevel: { in: ['jurusan', 'prodi'] }, user: { deletedAt: null, role: 'admin_tracer' } },
        include: {
          user: { select: { id: true, name: true, email: true, role: true, status: true, mustChangePassword: true, lastLoginAt: true } },
          department: { select: { id: true } },
          studyProgram: { select: { name: true, level: true, departmentId: true } },
        },
      }),
    ]);

    type Admin = { id: bigint; name: string; email: string | null; status: string; lastLoginAt: Date | null; scopes: string[] } & TargetCheck;
    const byDept = new Map<string, Map<string, Admin>>();
    const add = async (deptKey: string, s: (typeof scopes)[number], label: string) => {
      const users = byDept.get(deptKey) ?? new Map<string, Admin>();
      byDept.set(deptKey, users);
      const key = s.user.id.toString();
      const existing = users.get(key);
      if (existing) existing.scopes.push(label);
      else users.set(key, { id: s.user.id, name: s.user.name, email: s.user.email, status: s.user.status, lastLoginAt: s.user.lastLoginAt, scopes: [label], ...(await this.check(actor, s.user)) });
    };
    for (const s of scopes) {
      if (s.scopeLevel === 'jurusan' && s.department) await add(s.department.id.toString(), s, 'Seluruh jurusan');
      if (s.scopeLevel === 'prodi' && s.studyProgram) await add(s.studyProgram.departmentId?.toString() ?? 'none', s, `Prodi ${s.studyProgram.level} ${s.studyProgram.name}`);
    }
    const groups = departments.map((d) => ({ department: d, admins: [...(byDept.get(d.id.toString())?.values() ?? [])] }));
    const orphan = [...(byDept.get('none')?.values() ?? [])];
    return orphan.length ? [...groups, { department: { id: null, name: 'Prodi tanpa jurusan', code: null, isActive: true }, admins: orphan }] : groups;
  }

  /** Mulai sesi sebagai akun tujuan. Sesi asli (refresh token di cookie) dicabut; kembali lewat stop(). */
  async start(actor: AuthUser, targetId: bigint, currentRefresh: string | undefined, meta: RequestMeta) {
    await this.assertActor(actor);
    const target = await this.prisma.user.findFirst({ where: { id: targetId, deletedAt: null } });
    if (!target) throw notFound('Akun admin');
    const { canImpersonate, reason } = await this.check(actor, target);
    if (!canImpersonate) throw new AppException('VALIDATION_FAILED', `Tidak bisa login sebagai akun ini: ${reason}.`, HttpStatus.UNPROCESSABLE_ENTITY);

    if (currentRefresh) await this.auth.logout(currentRefresh);
    await this.audit.log({ userId: actor.id, action: 'auth.impersonate_start', subjectType: 'user', subjectId: target.id, newValues: { target: target.name, email: target.email }, meta });
    return this.auth.startSession(target, meta, { impersonatorId: actor.id, expiresAt: new Date(Date.now() + IMPERSONATION_TTL_MS) });
  }

  /** Akhiri "login as" dan kembali ke akun asli (sesi baru untuk akun asli). */
  async stop(user: AuthUser, currentRefresh: string | undefined, meta: RequestMeta) {
    let impersonatorId = user.impersonatorId;
    if (currentRefresh) {
      const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(currentRefresh) } });
      impersonatorId = row?.impersonatorId ?? impersonatorId;
      await this.auth.logout(currentRefresh);
    }
    if (!impersonatorId) throw new AppException('VALIDATION_FAILED', 'Sesi ini bukan sesi login as.', HttpStatus.UNPROCESSABLE_ENTITY);
    const original = await this.prisma.user.findFirst({ where: { id: impersonatorId, deletedAt: null, status: 'active' } });
    if (!original) throw forbidden('Akun asli Anda tidak aktif lagi. Silakan masuk ulang.');
    await this.audit.log({ userId: original.id, action: 'auth.impersonate_stop', subjectType: 'user', subjectId: user.id, newValues: { target: user.name }, meta });
    return this.auth.startSession(original, meta);
  }
}
