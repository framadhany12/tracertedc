import { AppException } from '../../common/app-exception';
import { ImpersonationService } from './impersonation.service';

const meta = { ip: '127.0.0.1', userAgent: 'jest' } as never;
const superAdmin = { id: 1n, role: 'super_admin', name: 'Super' } as const;

const errorCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return ((e as AppException).getResponse?.() as { code?: string })?.code ?? (e as Error).message;
  }
};

type U = { id: bigint; role: string; status: string; mustChangePassword: boolean; name: string; email: string | null; deletedAt: null };
const user = (id: bigint, over: Partial<U> = {}): U => ({ id, role: 'admin_tracer', status: 'active', mustChangePassword: false, name: `Admin ${id}`, email: null, deletedAt: null, ...over });

function setup(users: U[], scopes: Record<string, { scopeLevel: string; departmentId?: bigint; studyProgramId?: bigint }[]>, refreshRow: { impersonatorId: bigint | null } | null = null) {
  const prisma = {
    user: { findFirst: jest.fn(async ({ where }) => users.find((u) => u.id === where.id && (!where.status || u.status === where.status)) ?? null) },
    adminScope: { findMany: jest.fn(async ({ where }) => scopes[where.userId.toString()] ?? []) },
    studyProgram: { findMany: jest.fn(async () => [{ id: 10n }]) },
    refreshToken: { findUnique: jest.fn(async () => refreshRow) },
  };
  const auth = { logout: jest.fn(), startSession: jest.fn(async (u: { id: bigint }, _m: unknown, imp?: unknown) => ({ userId: u.id, imp })) };
  const audit = { log: jest.fn() };
  return { svc: new ImpersonationService(prisma as never, auth as never, audit as never), auth, audit };
}

const jurusan = { scopeLevel: 'jurusan', departmentId: 3n };
const univ = { scopeLevel: 'universitas' };

describe('login as jurusan', () => {
  it('super admin bisa masuk sebagai admin jurusan; sesi lama dicabut, sesi baru bertanda & 2 jam', async () => {
    const { svc, auth, audit } = setup([user(2n)], { '2': [jurusan] });
    const before = Date.now();
    const res = (await svc.start(superAdmin, 2n, 'cookie-lama', meta)) as unknown as { userId: bigint; imp: { impersonatorId: bigint; expiresAt: Date } };
    expect(auth.logout).toHaveBeenCalledWith('cookie-lama');
    expect(res.userId).toBe(2n);
    expect(res.imp.impersonatorId).toBe(1n);
    expect(res.imp.expiresAt.getTime() - before).toBeGreaterThanOrEqual(2 * 3_600_000 - 1000);
    expect(res.imp.expiresAt.getTime() - before).toBeLessThanOrEqual(2 * 3_600_000 + 1000);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.impersonate_start', subjectId: 2n }));
  });

  it('admin universitas boleh; admin jurusan tidak boleh memakai fitur ini', async () => {
    const univAdmin = { id: 5n, role: 'admin_tracer', name: 'Univ' } as const;
    const ok = setup([user(2n)], { '5': [univ], '2': [jurusan] });
    expect(await errorCode(ok.svc.start(univAdmin, 2n, undefined, meta))).toBe('OK');
    const jurAdmin = { id: 6n, role: 'admin_tracer', name: 'Jur' } as const;
    const no = setup([user(2n)], { '6': [jurusan], '2': [jurusan] });
    expect(await errorCode(no.svc.start(jurAdmin, 2n, undefined, meta))).toBe('FORBIDDEN');
  });

  it('tidak bisa login as akun universitas, super admin, alumni, nonaktif, atau yang wajib ganti sandi', async () => {
    const cases: [U, Record<string, object[]>][] = [
      [user(2n), { '2': [univ] }],
      [user(2n, { role: 'super_admin' }), {}],
      [user(2n, { role: 'alumni' }), {}],
      [user(2n, { status: 'suspended' }), { '2': [jurusan] }],
      [user(2n, { mustChangePassword: true }), { '2': [jurusan] }],
    ];
    for (const [target, scopes] of cases) {
      const { svc, auth } = setup([target], scopes as never);
      expect(await errorCode(svc.start(superAdmin, 2n, undefined, meta))).toBe('VALIDATION_FAILED');
      expect(auth.startSession).not.toHaveBeenCalled();
    }
  });

  it('tidak bisa login as berantai dari sesi login as', async () => {
    const { svc } = setup([user(2n), user(3n)], { '2': [jurusan], '3': [jurusan] });
    expect(await errorCode(svc.start({ ...superAdmin, impersonatorId: 9n } as never, 3n, undefined, meta))).toBe('FORBIDDEN');
  });

  it('kembali ke akun asli memakai impersonator dari refresh token, lalu sesi baru untuk akun asli', async () => {
    const { svc, auth, audit } = setup([user(1n, { role: 'super_admin' })], {}, { impersonatorId: 1n });
    const res = (await svc.stop({ id: 2n, role: 'admin_tracer', name: 'Admin 2' }, 'cookie-imp', meta)) as unknown as { userId: bigint; imp?: unknown };
    expect(auth.logout).toHaveBeenCalledWith('cookie-imp');
    expect(res.userId).toBe(1n);
    expect(res.imp).toBeUndefined();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.impersonate_stop' }));
  });

  it('stop di sesi biasa ditolak', async () => {
    const { svc } = setup([], {}, { impersonatorId: null });
    expect(await errorCode(svc.stop({ id: 2n, role: 'admin_tracer', name: 'Admin 2' }, 'cookie', meta))).toBe('VALIDATION_FAILED');
  });
});
