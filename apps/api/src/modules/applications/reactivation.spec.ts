import { AppException } from '../../common/app-exception';
import { ApplicationsService } from './applications.service';
import { TalentsService } from './talents';

const errorCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return ((e as AppException).getResponse?.() as { code?: string })?.code ?? (e as Error).message;
  }
};

function appService(application: { status: string; reactivationCount: number }) {
  const app = { id: 11n, alumniId: 3n, jobPostingId: 9n, ...application };
  const tx = {
    jobApplication: {
      updateMany: jest.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: jest.fn(async () => ({ ...app, status: 'applied' })),
    },
    applicationStatusHistory: { create: jest.fn() },
    conversation: { updateMany: jest.fn(async () => ({ count: 0 })), create: jest.fn() },
  };
  const prisma = {
    jobApplication: {
      findUnique: jest.fn(async ({ where }: { where: { id?: bigint } }) => (where.id ? { ...app, jobPosting: { company: {} } } : app)),
    },
    companyUser: { findMany: jest.fn(async () => [{ userId: 50n }]) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const alumniService = { forUser: jest.fn(async () => ({ id: 3n, name: 'Budi' })), assertCanApply: jest.fn(async () => ({ id: 70n })) };
  const jobs = { assertOpen: jest.fn(async () => ({ id: 9n, companyId: 5n, title: 'Teknisi' })), matches: jest.fn(() => ({ matches: true })) };
  const notifications = { notify: jest.fn() };
  const realtime = { emit: jest.fn() };
  const svc = new ApplicationsService(prisma as never, alumniService as never, jobs as never, {} as never, notifications as never, realtime as never);
  return { svc, tx, notifications };
}

describe('aktifkan kembali lamaran yang ditarik', () => {
  it('alumni boleh mengaktifkan kembali sendiri satu kali (jatah bertambah)', async () => {
    const { svc, tx, notifications } = appService({ status: 'withdrawn', reactivationCount: 0 });
    expect(await errorCode(svc.reactivate(1n, 11n))).toBe('OK');
    expect(tx.jobApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 11n, status: 'withdrawn', reactivationCount: { lt: 1 } },
        data: expect.objectContaining({ status: 'applied', reactivationCount: { increment: 1 } }),
      }),
    );
    expect(tx.applicationStatusHistory.create).toHaveBeenCalledWith({ data: expect.objectContaining({ fromStatus: 'withdrawn', toStatus: 'applied' }) });
    expect(notifications.notify).toHaveBeenCalled();
  });

  it('kesempatan kedua ditolak', async () => {
    const { svc, tx } = appService({ status: 'withdrawn', reactivationCount: 1 });
    expect(await errorCode(svc.reactivate(1n, 11n))).toBe('ALREADY_APPLIED');
    expect(tx.jobApplication.updateMany).not.toHaveBeenCalled();
  });

  it('lewat undangan perusahaan tetap boleh walau jatah habis, dan tidak memakai jatah', async () => {
    const { svc, tx } = appService({ status: 'withdrawn', reactivationCount: 1 });
    expect(await errorCode(svc.reactivate(1n, 11n, { invitationId: 77n }))).toBe('OK');
    const call = (tx.jobApplication.updateMany.mock.calls[0] as unknown[])[0] as { where: object; data: Record<string, unknown> };
    expect(call.where).toEqual({ id: 11n, status: 'withdrawn' });
    expect(call.data.jobInvitationId).toBe(77n);
    expect(call.data.reactivationCount).toBeUndefined();
    expect(tx.conversation.create).toHaveBeenCalled(); // belum ada percakapan → dibuat
  });

  it('lamaran yang tidak ditarik tidak bisa "diaktifkan kembali"', async () => {
    const { svc } = appService({ status: 'reviewed', reactivationCount: 0 });
    expect(await errorCode(svc.reactivate(1n, 11n))).toBe('INVALID_STATUS_TRANSITION');
  });

  it('apply() pada lowongan yang pernah ditarik diteruskan ke aktifkan kembali', async () => {
    const { svc } = appService({ status: 'withdrawn', reactivationCount: 1 });
    expect(await errorCode(svc.apply(1n, 9n))).toBe('ALREADY_APPLIED'); // jatah habis
    const again = appService({ status: 'withdrawn', reactivationCount: 1 });
    expect(await errorCode(again.svc.apply(1n, 9n, undefined, 77n))).toBe('OK'); // lewat undangan
  });
});

function talentService(opts: { application?: { status: string } | null; invitation?: { id: bigint; status: string } | null }) {
  const prisma = {
    jobInvitation: {
      count: jest.fn(async () => 0),
      findUnique: jest.fn(async () => opts.invitation ?? null),
      create: jest.fn(async ({ data }) => ({ id: 1n, ...data })),
      update: jest.fn(async ({ data }) => ({ id: opts.invitation?.id, ...data })),
    },
    jobPosting: { findFirst: jest.fn(async () => ({ id: 9n, title: 'Teknisi', company: { name: 'PT Uji' } })) },
    alumni: { findFirst: jest.fn(async () => ({ id: 3n, userId: null })) },
    jobApplication: { findUnique: jest.fn(async () => opts.application ?? null) },
  };
  const settings = { get: jest.fn(async () => 50) };
  return { svc: new TalentsService(prisma as never, { notify: jest.fn() } as never, settings as never, {} as never, {} as never), prisma };
}

describe('undangan perusahaan setelah alumni menarik lamaran', () => {
  const dto = { jobPostingId: 9n, message: 'Silakan melamar lagi' };

  it('boleh mengundang alumni yang menarik lamaran; undangan lama dipakai ulang', async () => {
    const { svc, prisma } = talentService({ application: { status: 'withdrawn' }, invitation: { id: 4n, status: 'accepted' } });
    expect(await errorCode(svc.invite(5n, 8n, 3n, dto))).toBe('OK');
    expect(prisma.jobInvitation.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 4n }, data: expect.objectContaining({ status: 'sent' }) }));
  });

  it('boleh mengundang alumni yang menarik lamaran tanpa undangan sebelumnya', async () => {
    const { svc, prisma } = talentService({ application: { status: 'withdrawn' } });
    expect(await errorCode(svc.invite(5n, 8n, 3n, dto))).toBe('OK');
    expect(prisma.jobInvitation.create).toHaveBeenCalled();
  });

  it('tetap menolak bila lamaran masih aktif atau undangan masih menunggu', async () => {
    expect(await errorCode(talentService({ application: { status: 'reviewed' } }).svc.invite(5n, 8n, 3n, dto))).toBe('ALREADY_APPLIED');
    expect(await errorCode(talentService({ application: { status: 'withdrawn' }, invitation: { id: 4n, status: 'sent' } }).svc.invite(5n, 8n, 3n, dto))).toBe('CONFLICT');
  });
});
