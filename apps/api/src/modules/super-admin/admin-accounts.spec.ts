import { SuperAdminService } from './super-admin.service';

jest.mock('argon2', () => ({ hash: jest.fn(async (p: string) => `hash:${p}`) }));

const actor = { id: 1n, role: 'super_admin', name: 'Super' } as never;
const meta = { ip: '127.0.0.1', userAgent: 'jest' } as never;

type U = { id: bigint; role: 'admin_tracer' | 'super_admin'; status: string; email: string | null; name: string; deletedAt: null };

function setup(users: U[], otherActiveSupers = 1) {
  const prisma = {
    user: {
      findFirst: jest.fn(async ({ where }) => {
        const u = users.find((x) => x.id === where.id);
        return u ? { ...u, adminScopes: [{ scopeLevel: 'jurusan', studyProgramId: null, departmentId: 3n }] } : null;
      }),
      count: jest.fn(async () => otherActiveSupers),
      update: jest.fn((args) => ({ op: 'user.update', args })),
    },
    adminScope: { deleteMany: jest.fn((args) => ({ op: 'scope.delete', args })) },
    refreshToken: { updateMany: jest.fn((args) => ({ op: 'refresh.revoke', args })) },
    accountActivation: { updateMany: jest.fn((args) => ({ op: 'activation.revoke', args })) },
    passwordResetToken: { updateMany: jest.fn((args) => ({ op: 'reset.revoke', args })) },
    $transaction: jest.fn(async (ops: unknown[]) => ops),
  };
  const audit = { log: jest.fn() };
  const svc = new SuperAdminService(prisma as never, audit as never, {} as never, {} as never);
  return { svc, prisma, audit };
}

const tracer: U = { id: 7n, role: 'admin_tracer', status: 'pending_activation', email: 'admin.mesin@tedc.ac.id', name: 'Admin Mesin', deletedAt: null };
const otherSuper: U = { id: 9n, role: 'super_admin', status: 'active', email: 'super2@tedc.ac.id', name: 'Super 2', deletedAt: null };

describe('super admin: ubah sandi akun admin', () => {
  it('menetapkan sandi sementara, mengaktifkan akun yang belum aktivasi, dan mencabut semua sesi & tautan', async () => {
    const { svc, prisma, audit } = setup([tracer]);
    await expect(svc.setAdminPassword(actor, 7n, 'Sementara123', meta)).resolves.toMatchObject({ ok: true, mustChangePassword: true });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 7n },
      data: expect.objectContaining({ password: 'hash:Sementara123', mustChangePassword: true, status: 'active', failedLoginCount: 0 }),
    });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
    expect(prisma.accountActivation.updateMany).toHaveBeenCalled();
    expect(prisma.passwordResetToken.updateMany).toHaveBeenCalled();
    // Sandi tidak pernah ikut tercatat di log audit.
    expect(JSON.stringify(audit.log.mock.calls, (_, v) => (typeof v === 'bigint' ? v.toString() : v))).not.toContain('Sementara123');
  });

  it('akun yang disuspend tetap disuspend', async () => {
    const { svc, prisma } = setup([{ ...tracer, status: 'suspended' }]);
    await expect(svc.setAdminPassword(actor, 7n, 'Sementara123', meta)).resolves.toMatchObject({ suspended: true });
    expect(prisma.user.update.mock.calls[0][0].data.status).toBeUndefined();
  });

  it('menolak sandi lemah dan akun sendiri', async () => {
    const { svc } = setup([tracer]);
    await expect(svc.setAdminPassword(actor, 7n, 'abcdefgh', meta)).rejects.toThrow(/huruf serta angka/);
    await expect(svc.setAdminPassword(actor, 1n, 'Sementara123', meta)).rejects.toThrow(/Keamanan akun/);
  });
});

describe('super admin: tambah akun admin', () => {
  function createSetup() {
    const tx = {
      user: { create: jest.fn(async ({ data }) => ({ id: 20n, ...data })) },
      adminScope: { createMany: jest.fn(async () => ({ count: 1 })) },
      accountActivation: { create: jest.fn(async () => ({})) },
    };
    const prisma = {
      user: { findUnique: jest.fn(async () => null) },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const audit = { log: jest.fn() };
    const messaging = { send: jest.fn(async () => ({})) };
    const settings = { get: jest.fn(async () => 7) };
    const svc = new SuperAdminService(prisma as never, audit as never, messaging as never, settings as never);
    return { svc, tx, audit, messaging };
  }
  const base = { name: 'Admin Universitas', email: 'Univ@TEDC.ac.id', scopes: [{ scopeLevel: 'universitas' as const }] };

  it('verifikasi manual: akun langsung aktif dengan sandi sementara, tanpa email aktivasi', async () => {
    const { svc, tx, audit, messaging } = createSetup();
    const r = await svc.createAdmin(actor, { ...base, password: 'Sementara123' }, meta);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: 'univ@tedc.ac.id', status: 'active', password: 'hash:Sementara123', mustChangePassword: true, emailVerifiedAt: expect.any(Date) }),
    });
    expect(tx.accountActivation.create).not.toHaveBeenCalled();
    expect(messaging.send).not.toHaveBeenCalled();
    expect(r).toMatchObject({ manualVerification: true, password: undefined });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ newValues: expect.objectContaining({ manualVerification: true }) }));
  });

  it('tanpa sandi: tetap lewat tautan aktivasi email', async () => {
    const { svc, tx, messaging } = createSetup();
    await svc.createAdmin(actor, base, meta);
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: 'pending_activation' }) });
    expect(tx.accountActivation.create).toHaveBeenCalled();
    expect(messaging.send).toHaveBeenCalled();
  });

  it('sandi lemah ditolak', async () => {
    const { svc, tx } = createSetup();
    await expect(svc.createAdmin(actor, { ...base, password: 'abcdefgh' }, meta)).rejects.toThrow(/huruf serta angka/);
    expect(tx.user.create).not.toHaveBeenCalled();
  });
});

describe('super admin: hapus akun admin', () => {
  it('soft delete: cakupan dihapus, sesi dicabut, email dibebaskan, jejak di audit', async () => {
    const { svc, prisma, audit } = setup([tracer]);
    await expect(svc.removeAdmin(actor, 7n, meta)).resolves.toEqual({ ok: true });
    expect(prisma.adminScope.deleteMany).toHaveBeenCalledWith({ where: { userId: 7n } });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 7n },
      data: expect.objectContaining({ deletedAt: expect.any(Date), status: 'suspended', email: null, password: null }),
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'admin.delete', oldValues: expect.objectContaining({ email: 'admin.mesin@tedc.ac.id' }) }));
  });

  it('tidak bisa menghapus akun sendiri atau super admin aktif terakhir', async () => {
    const { svc } = setup([otherSuper], 0);
    await expect(svc.removeAdmin(actor, 1n, meta)).rejects.toThrow(/akun sendiri/);
    await expect(svc.removeAdmin(actor, 9n, meta)).rejects.toThrow(/minimal satu super admin/);
  });

  it('super admin lain boleh dihapus selama masih ada super admin aktif lain', async () => {
    const { svc } = setup([otherSuper], 1);
    await expect(svc.removeAdmin(actor, 9n, meta)).resolves.toEqual({ ok: true });
  });

  it('akun yang tidak ada atau bukan admin ditolak', async () => {
    const { svc } = setup([]);
    await expect(svc.removeAdmin(actor, 42n, meta)).rejects.toThrow(/tidak ditemukan/);
  });
});
