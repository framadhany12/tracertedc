import { AppException } from '../../common/app-exception';
import { ApplicationsService } from './applications.service';

const errorCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return ((e as AppException).getResponse?.() as { code?: string })?.code ?? (e as Error).message;
  }
};

function setup(appStatus: string, interviewStatus: string) {
  const app = { id: 11n, alumniId: 3n, status: appStatus, jobPosting: { companyId: 5n, title: 'Teknisi', company: {} } };
  const tx = { interviewSchedule: { updateMany: jest.fn(async () => ({ count: 1 })) } };
  const prisma = {
    interviewSchedule: { findUnique: jest.fn(async () => ({ id: 7n, jobApplicationId: 11n, status: interviewStatus })) },
    jobApplication: { findUnique: jest.fn(async () => app) },
    companyUser: { findMany: jest.fn(async () => [{ userId: 50n }]) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const alumniService = { forUser: jest.fn(async () => ({ id: 3n, name: 'Budi' })) };
  const notifications = { notify: jest.fn() };
  const svc = new ApplicationsService(prisma as never, alumniService as never, {} as never, {} as never, notifications as never, {} as never);
  return { svc, tx, notifications };
}

describe('jawaban alumni atas jadwal wawancara', () => {
  it('lamaran tahap wawancara tidak bisa ditarik', async () => {
    const { svc } = setup('interview', 'proposed');
    expect(await errorCode(svc.withdraw(1n, 11n))).toBe('INVALID_STATUS_TRANSITION');
  });

  it('tidak melanjutkan wajib disertai alasan', async () => {
    const { svc, tx } = setup('interview', 'proposed');
    expect(await errorCode(svc.respondInterview(1n, 7n, 'decline', '  '))).toBe('VALIDATION_FAILED');
    expect(tx.interviewSchedule.updateMany).not.toHaveBeenCalled();
  });

  it('tidak melanjutkan (juga setelah konfirmasi) menyimpan alasan dan memberi tahu perusahaan', async () => {
    const { svc, tx, notifications } = setup('interview', 'confirmed');
    expect(await errorCode(svc.respondInterview(1n, 7n, 'decline', 'Sudah diterima di tempat lain'))).toBe('OK');
    expect(tx.interviewSchedule.updateMany).toHaveBeenCalledWith({
      where: { id: 7n, status: 'confirmed' },
      data: { status: 'declined', alumniResponseNote: 'Sudah diterima di tempat lain' },
    });
    expect(notifications.notify).toHaveBeenCalledWith(
      [50n],
      expect.objectContaining({ type: 'interview.decline', title: 'Pelamar tidak melanjutkan wawancara', body: expect.stringContaining('Sudah diterima di tempat lain') }),
      tx,
    );
  });

  it('lanjut wawancara boleh tanpa catatan', async () => {
    const { svc, tx } = setup('interview', 'proposed');
    expect(await errorCode(svc.respondInterview(1n, 7n, 'confirm'))).toBe('OK');
    expect(tx.interviewSchedule.updateMany).toHaveBeenCalledWith({ where: { id: 7n, status: 'proposed' }, data: { status: 'confirmed', alumniResponseNote: null } });
  });

  it('jawaban yang sudah final tidak bisa diubah', async () => {
    expect(await errorCode(setup('interview', 'declined').svc.respondInterview(1n, 7n, 'confirm'))).toBe('INVALID_STATUS_TRANSITION');
    expect(await errorCode(setup('interview', 'confirmed').svc.respondInterview(1n, 7n, 'reschedule', 'Besok'))).toBe('INVALID_STATUS_TRANSITION');
    expect(await errorCode(setup('rejected', 'proposed').svc.respondInterview(1n, 7n, 'decline', 'Alasan apa saja'))).toBe('INVALID_STATUS_TRANSITION');
  });
});
