import { AppException } from '../../common/app-exception';
import { QuestionnairesService } from './questionnaires.service';

// Admin universitas: super_admin tidak perlu cek cakupan.
const actor = { id: 1n, role: 'super_admin', name: 'Uji' } as never;
const meta = { ip: '127.0.0.1', userAgent: 'jest' } as never;

function setup(row: { isLocked?: boolean; periods?: number; answers?: number; parentId?: bigint | null } | null) {
  const prisma = {
    questionnaire: {
      findUnique: jest.fn(async () =>
        row ? { id: 7n, title: 'Kuesioner Uji', version: 2, parentId: row.parentId ?? null, isLocked: row.isLocked ?? false, _count: { tracerPeriods: row.periods ?? 0, questions: 12 } } : null,
      ),
      updateMany: jest.fn((args) => ({ op: 'updateMany', args })),
      delete: jest.fn((args) => ({ op: 'delete', args })),
    },
    tracerAnswer: { count: jest.fn(async () => row?.answers ?? 0) },
    $transaction: jest.fn(async (ops: unknown[]) => ops),
  };
  const audit = { log: jest.fn() };
  return { svc: new QuestionnairesService(prisma as never, audit as never), prisma, audit };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as AppException).getResponse ? ((e as AppException).getResponse() as { code?: string }).code ?? (e as Error).message : (e as Error).message;
  }
  return 'OK';
};

describe('hapus kuesioner', () => {
  it('menghapus kuesioner yang belum dipakai dan mengalihkan versi turunan ke induknya', async () => {
    const { svc, prisma, audit } = setup({ parentId: 3n });
    await svc.deleteQuestionnaire(actor, 7n, meta);
    expect(prisma.questionnaire.updateMany).toHaveBeenCalledWith({ where: { parentId: 7n }, data: { parentId: 3n } });
    expect(prisma.questionnaire.delete).toHaveBeenCalledWith({ where: { id: 7n } });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'questionnaire.delete', subjectId: 7n }));
  });

  it('menolak kuesioner terkunci', async () => {
    const { svc, prisma } = setup({ isLocked: true });
    expect(await code(svc.deleteQuestionnaire(actor, 7n, meta))).not.toBe('OK');
    expect(prisma.questionnaire.delete).not.toHaveBeenCalled();
  });

  it('menolak kuesioner yang masih dipakai periode', async () => {
    const { svc, prisma } = setup({ periods: 1 });
    expect(await code(svc.deleteQuestionnaire(actor, 7n, meta))).toBe('CONFLICT');
    expect(prisma.questionnaire.delete).not.toHaveBeenCalled();
  });

  it('menolak kuesioner yang sudah punya jawaban', async () => {
    const { svc, prisma } = setup({ answers: 3 });
    expect(await code(svc.deleteQuestionnaire(actor, 7n, meta))).toBe('CONFLICT');
    expect(prisma.questionnaire.delete).not.toHaveBeenCalled();
  });

  it('kuesioner tidak ada → not found', async () => {
    const { svc } = setup(null);
    expect(await code(svc.deleteQuestionnaire(actor, 7n, meta))).not.toBe('OK');
  });
});
