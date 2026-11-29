import { AppException } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { SuperAdminService } from './super-admin.service';

const actor = { id: 1n, role: 'super_admin', name: 'Uji' } as never;
const meta = { ip: '127.0.0.1', userAgent: 'jest' } as never;

type Dept = { id: bigint; name: string; programs: number; scopes: number };

function setup(
  rows: { id: bigint; pddiktiCode: string; name: string; level: string; deletedAt: Date | null }[],
  usage = { alumni: 0, jobs: 0, scopes: 0, periods: 0 },
  departments: Dept[] = [{ id: 1n, name: 'Teknik Mesin', programs: 2, scopes: 0 }],
) {
  const prisma = {
    studyProgram: {
      findUnique: jest.fn(async ({ where }) => rows.find((r) => r.pddiktiCode === where.pddiktiCode) ?? null),
      findFirst: jest.fn(async ({ where }) => rows.find((r) => r.id === where.id && !r.deletedAt) ?? null),
      update: jest.fn(async ({ where, data }) => ({ ...rows.find((r) => r.id === where.id), ...data, isActive: data.isActive ?? true })),
      create: jest.fn(async ({ data }) => ({ id: 99n, ...data, isActive: true })),
    },
    department: {
      findUnique: jest.fn(async ({ where }) => {
        const d = departments.find((x) => x.id === where.id);
        return d ? { ...d, _count: { studyPrograms: d.programs, adminScopes: d.scopes }, studyPrograms: Array.from({ length: d.programs }, (_, i) => ({ id: BigInt(i) })) } : null;
      }),
      findFirst: jest.fn(async ({ where }) => departments.find((d) => (where.name ? d.name === where.name : false) && (!where.NOT || d.id !== where.NOT.id)) ?? null),
      create: jest.fn(async ({ data }) => ({ id: 50n, isActive: true, ...data })),
      update: jest.fn(async ({ where, data }) => ({ id: where.id, isActive: true, ...data })),
      delete: jest.fn(async () => ({})),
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
const prodi = (over: object = {}) => ({ pddiktiCode: '21401', name: 'Teknik Mesin', level: 'D3' as const, departmentId: 1n, ...over });

describe('program studi', () => {
  it('prodi yang masih dipakai tidak bisa dihapus dan pesannya menyebut pemakaiannya', async () => {
    const { svc, prisma } = setup([mesin], { alumni: 3, jobs: 1, scopes: 0, periods: 0 });
    await expect(svc.removeStudyProgram(actor, 5n, meta)).rejects.toThrow(/3 alumni, 1 lowongan.*Nonaktifkan/);
    await expect(svc.removeStudyProgram(actor, 5n, meta)).rejects.toBeInstanceOf(AppException);
    expect(prisma.studyProgram.update).not.toHaveBeenCalled();
  });

  it('prodi yang belum dipakai dihapus dan dicatat di audit', async () => {
    const { svc, prisma, audit } = setup([mesin]);
    await expect(svc.removeStudyProgram(actor, 5n, meta)).resolves.toEqual({ ok: true });
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ isActive: false, deletedAt: expect.any(Date) }) });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'study_program.delete' }));
  });

  it('menambah kode milik prodi yang pernah dihapus memulihkannya', async () => {
    const { svc, prisma, audit } = setup([{ ...mesin, deletedAt: new Date('2026-01-01') }]);
    const saved = await svc.saveStudyProgram(actor, null, prodi({ name: 'Teknik Mesin Produksi' }), meta);
    expect(prisma.studyProgram.create).not.toHaveBeenCalled();
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ deletedAt: null, isActive: true, name: 'Teknik Mesin Produksi' }) });
    expect(saved.name).toBe('Teknik Mesin Produksi');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'study_program.restore' }));
  });

  it('kode yang dipakai prodi aktif lain ditolak dengan nama prodinya', async () => {
    const { svc, prisma } = setup([mesin, { id: 6n, pddiktiCode: '57401', name: 'Manajemen Informatika', level: 'D3', deletedAt: null }]);
    await expect(svc.saveStudyProgram(actor, null, prodi({ name: 'Mesin Lagi' }), meta)).rejects.toThrow('Kode 21401 sudah dipakai prodi D3 Teknik Mesin.');
    await expect(svc.saveStudyProgram(actor, 6n, prodi({ name: 'Manajemen Informatika' }), meta)).rejects.toThrow(/sudah dipakai/);
    expect(prisma.studyProgram.create).not.toHaveBeenCalled();
  });

  it('prodi baru dibuat, dan prodi lama bisa diubah memakai kodenya sendiri', async () => {
    const { svc, prisma } = setup([mesin]);
    await svc.saveStudyProgram(actor, null, prodi({ pddiktiCode: '57401', name: 'Manajemen Informatika' }), meta);
    expect(prisma.studyProgram.create).toHaveBeenCalledWith({ data: expect.objectContaining({ departmentId: 1n }) });
    await svc.saveStudyProgram(actor, 5n, prodi({ level: 'D4', isActive: false }), meta);
    expect(prisma.studyProgram.update).toHaveBeenCalledWith({ where: { id: 5n }, data: expect.objectContaining({ level: 'D4', isActive: false }) });
  });

  it('prodi wajib berada di bawah jurusan yang ada', async () => {
    const { svc, prisma } = setup([mesin]);
    await expect(svc.saveStudyProgram(actor, null, prodi({ pddiktiCode: '57401', departmentId: 404n }), meta)).rejects.toThrow(/Pilih jurusan/);
    expect(prisma.studyProgram.create).not.toHaveBeenCalled();
  });
});

describe('jurusan', () => {
  it('jurusan yang masih menaungi prodi atau dipakai cakupan admin tidak bisa dihapus', async () => {
    const { svc, prisma } = setup([], undefined, [{ id: 1n, name: 'Teknik Mesin', programs: 2, scopes: 1 }]);
    await expect(svc.removeDepartment(actor, 1n, meta)).rejects.toThrow(/2 prodi dan 1 cakupan admin/);
    expect(prisma.department.delete).not.toHaveBeenCalled();
  });

  it('jurusan kosong bisa dihapus', async () => {
    const { svc, prisma } = setup([], undefined, [{ id: 2n, name: 'Teknik Kimia', programs: 0, scopes: 0 }]);
    await expect(svc.removeDepartment(actor, 2n, meta)).resolves.toEqual({ ok: true });
    expect(prisma.department.delete).toHaveBeenCalledWith({ where: { id: 2n } });
  });

  it('nama jurusan tidak boleh ganda', async () => {
    const { svc, prisma } = setup([]);
    await expect(svc.saveDepartment(actor, null, { name: 'Teknik Mesin' }, meta)).rejects.toThrow(/sudah ada/);
    expect(prisma.department.create).not.toHaveBeenCalled();
  });
});

describe('cakupan admin per jurusan', () => {
  const user = { id: 7n, role: 'admin_tracer' } as never;
  const prismaWith = (scopes: object[], programsByDept: Record<string, bigint[]>) =>
    ({
      adminScope: { findMany: jest.fn(async () => scopes) },
      studyProgram: {
        findMany: jest.fn(async ({ where }) =>
          (where.departmentId.in as bigint[]).flatMap((d) => (programsByDept[d.toString()] ?? []).map((id) => ({ id }))),
        ),
      },
    }) as never;

  it('admin jurusan mendapat semua prodi di bawah jurusannya', async () => {
    const ids = await scopedStudyProgramIds(prismaWith([{ scopeLevel: 'jurusan', departmentId: 1n }], { '1': [10n, 11n] }), user);
    expect(ids).toEqual([10n, 11n]);
  });

  it('cakupan jurusan dan prodi digabung tanpa duplikat', async () => {
    const ids = await scopedStudyProgramIds(
      prismaWith([{ scopeLevel: 'jurusan', departmentId: 1n }, { scopeLevel: 'prodi', studyProgramId: 11n }, { scopeLevel: 'prodi', studyProgramId: 30n }], { '1': [10n, 11n] }),
      user,
    );
    expect(ids?.map(String).sort()).toEqual(['10', '11', '30']);
  });

  it('cakupan universitas tetap tanpa batas', async () => {
    expect(await scopedStudyProgramIds(prismaWith([{ scopeLevel: 'universitas' }, { scopeLevel: 'jurusan', departmentId: 1n }], {}), user)).toBeNull();
  });
});
