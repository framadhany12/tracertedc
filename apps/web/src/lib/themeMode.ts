export type ThemeMode = 'system' | 'light' | 'dark';

/** Pengunjung tanpa pilihan tersimpan mendapat tema gelap, sama dengan skrip awal di index.html. */
export const DEFAULT_MODE: ThemeMode = 'dark';

export function parseStoredMode(saved: string | null): ThemeMode {
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : DEFAULT_MODE;
}
