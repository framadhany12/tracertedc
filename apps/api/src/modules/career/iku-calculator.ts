import type { ActivityType, FieldRelevance, IkuActivity } from '@prisma/client';

export interface IkuCareerInput {
  activityType: ActivityType;
  startDate: Date;
  isCurrent: boolean;
  salaryAmount: bigint | null;
  salaryRange: { minAmount: bigint; maxAmount: bigint | null } | null;
  fieldRelevance: FieldRelevance | null;
  province: string | null;
  salaryRangeId: bigint | null;
}

export interface IkuSettings {
  waitingMonthsMax: number;
  umpMultiplier: number;
  requireSalaryThreshold: boolean;
}

export interface IkuResult {
  currentActivity: IkuActivity;
  firstJobStartDate: Date | null;
  waitingMonths: number | null;
  fieldRelevance: FieldRelevance | null;
  salaryRangeId: bigint | null;
  meetsSalaryThreshold: boolean | null;
  countsForIku1: boolean;
}

/** Bulan penuh: lulus 2025-08-20, mulai 2026-01-05 → 4. */
export function fullMonthsBetween(from: Date, to: Date): number {
  if (to <= from) return 0;
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function monthlySalary(entry: Pick<IkuCareerInput, 'salaryAmount' | 'salaryRange'>): number | null {
  if (entry.salaryAmount !== null) return Number(entry.salaryAmount);
  if (!entry.salaryRange) return null;
  const min = Number(entry.salaryRange.minAmount);
  return entry.salaryRange.maxAmount === null ? min : (min + Number(entry.salaryRange.maxAmount)) / 2;
}

const WORKING: ActivityType[] = ['bekerja', 'wiraswasta'];

/** ump: UMP provinsi entri current pada tahun mulai, atau null bila tidak ada data. */
export function calculateIku(
  graduationDate: Date,
  entries: IkuCareerInput[],
  ump: number | null,
  settings: IkuSettings,
): IkuResult {
  const current = entries.find((e) => e.isCurrent) ?? null;
  const firstJob = entries
    .filter((e) => WORKING.includes(e.activityType))
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0];

  const waitingMonths = firstJob ? fullMonthsBetween(graduationDate, firstJob.startDate) : null;

  if (!current) {
    return {
      currentActivity: 'belum_diketahui',
      firstJobStartDate: firstJob?.startDate ?? null,
      waitingMonths,
      fieldRelevance: null,
      salaryRangeId: null,
      meetsSalaryThreshold: null,
      countsForIku1: false,
    };
  }

  let meetsSalaryThreshold: boolean | null = null;
  if (WORKING.includes(current.activityType)) {
    const salary = monthlySalary(current);
    if (salary !== null && ump !== null) meetsSalaryThreshold = salary >= settings.umpMultiplier * ump;
  }

  let countsForIku1 = false;
  if (current.activityType === 'studi_lanjut') {
    countsForIku1 = true;
  } else if (WORKING.includes(current.activityType)) {
    const inTime = waitingMonths !== null && waitingMonths <= settings.waitingMonthsMax;
    const salaryOk = !settings.requireSalaryThreshold || meetsSalaryThreshold === true;
    countsForIku1 = inTime && salaryOk;
  }

  return {
    currentActivity: current.activityType,
    firstJobStartDate: firstJob?.startDate ?? null,
    waitingMonths,
    fieldRelevance: current.fieldRelevance,
    salaryRangeId: current.salaryRangeId,
    meetsSalaryThreshold,
    countsForIku1,
  };
}
