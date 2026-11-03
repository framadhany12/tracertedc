import { AppException } from '../../common/app-exception';
import { SuperAdminService } from './super-admin.service';

const actor = { id: 1n, role: 'super_admin', name: 'Uji' } as never;
const meta = { ip: '127.0.0.1', userAgent: 'jest' } as never;

function setup(rows: { id: bigint; pddiktiCode: string; name: string; level: string; deletedAt: Date | null }[], usage = { alumni: 0, jobs: 0, scopes: 0, periods: 0 }) {
  const prisma = {
    studyProgram: {
      findUnique: jest.fn(async ({ where }) => rows.find((r) => r.pddiktiCode === where.pddiktiCode) ?? null),
      findFirst: jest.fn(async ({ where }) => rows.find((r) => r.id === where.id && !r.deletedAt) ?? null),
      update: jest.fn(async ({ where, data }) => ({ ...rows.find((r) => r.id === where.id), ...data, isActive: data.isActive ?? true })),
      create: jest.fn(async ({ data }) => ({ id: 99n, ...data, isActive: true })),
    },
    alumni: { count: jest.fn(async () => usage.alumni) },
    jobPostingStudyProgram: { count: jest.fn(async () => usage.jobs) },
    adminScope: { count: jest.fn(async () => usage.scopes) },
    tracerPeriodStudyProgram: { count: jest.fn(async () => usage.periods) },
  };
  const audit = { log: jest.fn() };
  const svc = new SuperAdminService(prisma as never, audit as never, {} as never, {} as never);
  return { svc, prisma, audit };
}

const mesin = { id: 5n, pddiktiCode: '21401', name: 'Teknik Mesin', level: 'D3', deletedAt: null };

describe('jurusan', () => {
  it('jurusan yang masih dipakai tidak bisa dihapus dan pesannya menyebut pemakaiannya', async () => {
    const { svc, prisma } = setup([mesin], { alumni: 3, jobs: 1, scopes: 0, periods: 0 });
    await expect(svc.removeStudyProgram(actor, 5n, meta)).rejects.toThrow(/3 alumni, 1 lowongan.*Nonaktifkan/);
    await expect(svc.removeStudyProgram(actor, 5n, meta)).rejects.toBeInstanceOf(AppException);
    expect(prisma.studyProgram.update).not.toHaveBeenCalled();
  });

  it('jurusan yang belum dipakai dihapus dan dicatat di audit', async () => {
    const { svc, prisma, audit } = setup([mesin]);
    await expect(svc.removeStudyProgram(actor, 5n, meta)).resolves.toEqual({ ok: true });
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }) });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'study_program.delete' }));
  });

  it('menambah kode milik jurusan yang pernah dihapus memulihkannya', async () => {
    const { svc, prisma, audit } = setup([{ ...mesin, deletedAt: new Date('2026-01-01') }]);
    const saved = await svc.saveStudyProgram(actor, null, { pddiktiCode: '21401', name: 'Teknik Mesin Produksi', level: 'D3' }, meta);
    expect(prisma.studyProgram.create).not.toHaveBeenCalled();
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ deletedAt: null, isActive: true, name: 'Teknik Mesin Produksi' }) });
    expect(saved.name).toBe('Teknik Mesin Produksi');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'study_program.restore' }));
  });

  it('kode yang dipakai jurusan aktif lain ditolak dengan nama jurusannya', async () => {
    const { svc, prisma } = setup([mesin, { id: 6n, pddiktiCode: '57401', name: 'Manajemen Informatika', level: 'D3', deletedAt: null }]);
    await expect(svc.saveStudyProgram(actor, null, { pddiktiCode: '21401', name: 'Mesin Lagi', level: 'D3' }, meta)).rejects.toThrow('Kode 21401 sudah dipakai jurusan D3 Teknik Mesin.');
    await expect(svc.saveStudyProgram(actor, 6n, { pddiktiCode: '21401', name: 'Manajemen Informatika', level: 'D3' }, meta)).rejects.toThrow(/sudah dipakai/);
    expect(prisma.studyProgram.create).not.toHaveBeenCalled();
  });

  it('jurusan baru dibuat, dan jurusan lama bisa diubah memakai kodenya sendiri', async () => {
    const { svc, prisma } = setup([mesin]);
    await svc.saveStudyProgram(actor, null, { pddiktiCode: '57401', name: 'Manajemen Informatika', level: 'D3' }, meta);
    expect(prisma.studyProgram.create).toHaveBeenCalled();
    await svc.saveStudyProgram(actor, 5n, { pddiktiCode: '21401', name: 'Teknik Mesin', level: 'D4', isActive: false }, meta);
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ level: 'D4', isActive: false }) });
  });
});
