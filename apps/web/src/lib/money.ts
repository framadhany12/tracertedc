/** Maksimal 15 digit (ratusan triliun) supaya tetap aman sebagai Number di JavaScript. */
const MAX_DIGITS = 15;

/** "5000000" → "5.000.000" (pemisah ribuan gaya Indonesia). */
export const formatThousands = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/**
 * Ambil digit dari teks ketikan/tempelan. Pecahan sen di belakang koma ("5.000.000,00") dibuang,
 * bukan digabung, supaya tempelan dari dokumen tidak berubah jadi 500 juta.
 */
export function parseMoney(text: string) {
  const noCents = text.replace(/,\d{0,2}\s*$/, '');
  return noCents.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, MAX_DIGITS);
}

/** Posisi kursor di teks terformat yang tepat berada setelah `digits` digit pertama. */
export function caretAfterDigits(formatted: string, digits: number) {
  let pos = 0;
  let seen = 0;
  while (pos < formatted.length && seen < digits) {
    if (/\d/.test(formatted[pos]!)) seen++;
    pos++;
  }
  return pos;
}
