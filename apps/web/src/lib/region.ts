/** "Prov. D.K.I. Jakarta" → "D.K.I. Jakarta" (sama dengan cleanProvinceName di server). */
export const cleanProvinceName = (name: string) => name.replace(/^prov(insi)?\.?\s+/i, '').trim();

/** Kunci pembanding nama wilayah: abaikan awalan "Prov.", titik, huruf besar/kecil, dan "Kep." vs "Kepulauan". */
export const regionKey = (name: string) =>
  cleanProvinceName(name)
    .toLowerCase()
    .replace(/\bkep\.\s*/g, 'kepulauan ')
    .replace(/\bkab\.\s*/g, 'kabupaten ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const sameRegionName = (a: string, b: string) => regionKey(a) === regionKey(b);
