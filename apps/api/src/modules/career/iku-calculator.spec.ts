import { calculateIku, fullMonthsBetween, IkuCareerInput } from './iku-calculator';

const settings = { waitingMonthsMax: 6, umpMultiplier: 1.2, requireSalaryThreshold: true };
const d = (s: string) => new Date(`${s}T00:00:00Z`);

const entry = (over: Partial<IkuCareerInput>): IkuCareerInput => ({
  activityType: 'bekerja',
  startDate: d('2026-01-05'),
  isCurrent: true,
  salaryAmount: null,
  salaryRange: null,
  fieldRelevance: 'tinggi',
  province: 'DKI Jakarta',
  salaryRangeId: null,
  ...over,
});

describe('fullMonthsBetween', () => {
  it('counts full months only', () => {
    expect(fullMonthsBetween(d('2025-08-20'), d('2026-01-05'))).toBe(4);
    expect(fullMonthsBetween(d('2025-08-20'), d('2026-02-20'))).toBe(6);
  });

  it('returns 0 when work started before graduation', () => {
    expect(fullMonthsBetween(d('2025-08-20'), d('2025-03-01'))).toBe(0);
  });
});

describe('calculateIku', () => {
  it('counts a job within the waiting limit and above 1.2 x UMP', () => {
    const r = calculateIku(d('2025-08-20'), [entry({ salaryAmount: 7_000_000n })], 5_000_000, settings);
    expect(r.waitingMonths).toBe(4);
    expect(r.meetsSalaryThreshold).toBe(true);
    expect(r.countsForIku1).toBe(true);
  });

  it('does not count a job below the salary threshold', () => {
    const r = calculateIku(d('2025-08-20'), [entry({ salaryAmount: 5_500_000n })], 5_000_000, settings);
    expect(r.meetsSalaryThreshold).toBe(false);
    expect(r.countsForIku1).toBe(false);
  });

  it('uses the range midpoint when no exact salary is given', () => {
    const r = calculateIku(
      d('2025-08-20'),
      [entry({ salaryRange: { minAmount: 5_000_000n, maxAmount: 10_000_000n } })],
      5_000_000,
      settings,
    );
    expect(r.meetsSalaryThreshold).toBe(true);
  });

  it('measures waiting time from the earliest job, not the current one', () => {
    const r = calculateIku(
      d('2025-08-20'),
      [
        entry({ isCurrent: false, startDate: d('2025-10-01'), salaryAmount: 7_000_000n }),
        entry({ startDate: d('2026-09-01'), salaryAmount: 9_000_000n }),
      ],
      5_000_000,
      settings,
    );
    expect(r.waitingMonths).toBe(1);
    expect(r.countsForIku1).toBe(true);
  });

  it('always counts further study', () => {
    const r = calculateIku(d('2025-08-20'), [entry({ activityType: 'studi_lanjut', fieldRelevance: null })], null, settings);
    expect(r.countsForIku1).toBe(true);
  });

  it('reports unknown when there is no current entry', () => {
    const r = calculateIku(d('2025-08-20'), [], 5_000_000, settings);
    expect(r.currentActivity).toBe('belum_diketahui');
    expect(r.countsForIku1).toBe(false);
  });
});
