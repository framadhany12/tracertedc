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

/** Kunci pembanding nama kabupaten/kota: "Kab. Bandung" = "Kabupaten Bandung", tanpa titik/huruf besar. */
export const regencyKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/\bkab\.\s*/g, 'kabupaten ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();

type RegionRow = { code: string; name: string };

/**
 * Indeks nama → kode master wilayah, untuk kolom kode di berkas ekspor.
 * Isian lokasi (profil alumni, perusahaan) disimpan sebagai nama; kodenya dicari dari master.
 */
export function regionCodeIndex(provinces: RegionRow[], regencies: (RegionRow & { provinceCode: string })[]) {
  const provByKey = new Map(provinces.map((p) => [provinceKey(p.name), p.code]));
  const regByKey = new Map<string, string>();
  for (const r of regencies) regByKey.set(`${r.provinceCode}|${regencyKey(r.name)}`, r.code);
  const provinceCode = (name: string | null | undefined) => (name ? (provByKey.get(provinceKey(name)) ?? null) : null);
  const regencyCode = (provinceName: string | null | undefined, name: string | null | undefined) => {
    const prov = provinceCode(provinceName);
    return prov && name ? (regByKey.get(`${prov}|${regencyKey(name)}`) ?? null) : null;
  };
  return { provinceCode, regencyCode };
}
