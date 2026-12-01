import { NotificationsService } from './notifications.service';

const notif = (id: string, url?: string) => ({ id, data: url ? { url } : null });

function setup(rows: { id: string; data: unknown }[], extra: Record<string, unknown> = {}) {
  const prisma = {
    notification: {
      findMany: jest.fn(async () => rows),
      updateMany: jest.fn(async ({ where }) => ({ count: where.id.in.length })),
    },
    ...extra,
  };
  return { svc: new NotificationsService(prisma as never, {} as never, {} as never), prisma };
}

describe('badge menu sidebar', () => {
  it('readPath hanya menandai notifikasi untuk menu itu dan turunannya', async () => {
    const { svc, prisma } = setup([
      notif('a', '/rekrutmen/lowongan/1'),
      notif('b', '/rekrutmen'),
      notif('c', '/rekrutmen/talenta'),
      notif('d', '/rekrutmenx'),
      notif('e', '/perusahaan'),
      notif('f'),
    ]);
    await svc.readPath(9n, '/rekrutmen');
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['a', 'b', 'c'] } }, data: { readAt: expect.any(Date) } });
  });

  it('navCounts mengelompokkan notifikasi per tautan dan menghitung pending alumni', async () => {
    const { svc } = setup([notif('a', '/lamaran'), notif('b', '/lamaran'), notif('c', '/undangan'), notif('d', 'https://luar.example')], {
      alumni: { findFirst: jest.fn(async () => ({ id: 3n })) },
      jobInvitation: { count: jest.fn(async () => 2) },
      interviewSchedule: { count: jest.fn(async () => 1) },
      jobApplication: { count: jest.fn(async () => 1) },
    });
    const res = await svc.navCounts({ id: 9n, role: 'alumni', name: 'A' });
    expect(res.unreadByUrl).toEqual({ '/lamaran': 2, '/undangan': 1 });
    expect(res.pending).toEqual({ '/undangan': 2, '/lamaran': 2 });
  });

  it('admin jurusan/prodi tidak punya antrean verifikasi', async () => {
    const { svc } = setup([], {
      adminScope: { findMany: jest.fn(async () => [{ scopeLevel: 'jurusan', departmentId: 1n }]) },
      studyProgram: { findMany: jest.fn(async () => [{ id: 5n }]) },
    });
    expect((await svc.navCounts({ id: 9n, role: 'admin_tracer', name: 'J' })).pending).toEqual({});
  });
});
