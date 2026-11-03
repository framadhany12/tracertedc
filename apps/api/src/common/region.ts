/** Jenis isian wilayah pada pertanyaan kuesioner: `validation.region`. */
export type RegionLevel = 'country' | 'province' | 'regency';

export const regionLevelOf = (validation: unknown): RegionLevel | null => {
  const level = (validation as { region?: unknown } | null)?.region;
  return level === 'country' || level === 'province' || level === 'regency' ? level : null;
};

/** "Prov. D.K.I. Jakarta" → "D.K.I. Jakarta": nama provinsi tanpa awalan, untuk riwayat karier. */
export const cleanProvinceName = (name: string) => name.replace(/^prov(insi)?\.?\s+/i, '').trim();

/**
 * Kunci pembanding nama provinsi antar-sumber: master Kemdiktisaintek ("Prov. D.K.I. Jakarta",
 * "Prov. Kep. Riau") vs isian bebas UMP ("DKI Jakarta", "Kepulauan Riau").
 */
export const provinceKey = (name: string) =>
  cleanProvinceName(name)
    .toLowerCase()
    .replace(/\bkep\.\s*/g, 'kepulauan ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
