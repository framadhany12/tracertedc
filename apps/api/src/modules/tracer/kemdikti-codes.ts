import type { ActivityType, FieldRelevance } from '@prisma/client';

/**
 * Kuesioner bisa memakai nilai internal (`bekerja`, `tinggi`) atau kode Kemdiktisaintek (F8 `1`, F14 `1`–`5`).
 * Fungsi di sini menerjemahkan kode ke nilai internal untuk riwayat karier & IKU 1.
 */

/** F8. Kode 2 (belum memungkinkan bekerja) tidak punya padanan riwayat karier → null. */
const ACTIVITY_BY_CODE: Record<string, ActivityType> = { '1': 'bekerja', '3': 'wiraswasta', '4': 'studi_lanjut', '5': 'mencari_kerja' };
const CODE_BY_ACTIVITY: Record<ActivityType, string> = { bekerja: '1', wiraswasta: '3', studi_lanjut: '4', mencari_kerja: '5' };

/** F14: 1 sangat relevan … 5 tidak relevan. */
const RELEVANCE_BY_CODE: Record<string, FieldRelevance> = { '1': 'tinggi', '2': 'tinggi', '3': 'sedang', '4': 'rendah', '5': 'rendah' };

const ACTIVITIES: ActivityType[] = ['bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja'];
const RELEVANCES: FieldRelevance[] = ['tinggi', 'sedang', 'rendah'];

export function activityFromAnswer(value: string | undefined): ActivityType | null {
  if (!value) return null;
  if ((ACTIVITIES as string[]).includes(value)) return value as ActivityType;
  return ACTIVITY_BY_CODE[value] ?? null;
}

export function relevanceFromAnswer(value: string | undefined): FieldRelevance | null {
  if (!value) return null;
  if ((RELEVANCES as string[]).includes(value)) return value as FieldRelevance;
  return RELEVANCE_BY_CODE[value] ?? null;
}

/** Untuk prefill: pilih opsi yang cocok, baik nilai internal maupun kode F8. */
export function activityOptionValues(activity: ActivityType): string[] {
  return [activity, CODE_BY_ACTIVITY[activity]];
}

/** F502: masa tunggu (bulan) → tanggal mulai = tanggal lulus + n bulan. */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}
