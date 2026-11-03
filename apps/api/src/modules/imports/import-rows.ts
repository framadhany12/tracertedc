import { normalizePhone } from '../../infra/crypto';

export const IMPORT_COLUMNS = ['nim', 'nama', 'email', 'no_hp', 'kode_prodi', 'tahun_masuk', 'tanggal_lulus', 'ipk', 'jenis_kelamin'] as const;
export type RawRow = Partial<Record<(typeof IMPORT_COLUMNS)[number], unknown>>;

export interface CleanRow {
  nim: string;
  name: string;
  email: string | null;
  phone: string | null;
  pddiktiCode: string;
  entryYear: number | null;
  graduationDate: string;
  gpa: number | null;
  gender: 'L' | 'P' | null;
}

export interface RowError {
  row: number;
  nim: string;
  messages: string[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object' && v && 'text' in v) return String((v as { text: unknown }).text).trim();
  if (typeof v === 'object' && v && 'result' in v) return String((v as { result: unknown }).result).trim();
  return String(v).trim();
}

function parseDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = text(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

/** Validasi B1 langkah 3. Prodi dicek terhadap daftar kode yang boleh untuk admin ini. */
export function validateRow(raw: RawRow, rowNo: number, allowedCodes: Set<string>, today = new Date()): CleanRow | RowError {
  const messages: string[] = [];
  const nim = text(raw.nim);
  const name = text(raw.nama);
  const emailRaw = text(raw.email).toLowerCase();
  const phoneRaw = text(raw.no_hp);
  const code = text(raw.kode_prodi);
  const grad = parseDate(raw.tanggal_lulus);
  const gpaRaw = text(raw.ipk).replace(',', '.');
  const entryRaw = text(raw.tahun_masuk);
  const genderRaw = text(raw.jenis_kelamin).toUpperCase();

  if (!nim) messages.push('NIM wajib diisi');
  if (!name) messages.push('Nama wajib diisi');
  if (emailRaw && !EMAIL.test(emailRaw)) messages.push('Format email tidak valid');
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (phoneRaw && !phone) messages.push('Nomor HP tidak valid');
  if (!code) messages.push('Kode prodi wajib diisi');
  else if (!allowedCodes.has(code)) messages.push(`Kode prodi ${code} tidak ada atau di luar cakupan Anda`);
  if (!grad) messages.push('Tanggal lulus wajib, format YYYY-MM-DD atau DD/MM/YYYY');
  else if (new Date(`${grad}T00:00:00Z`) > today) messages.push('Tanggal lulus di masa depan');
  const gpa = gpaRaw ? Number(gpaRaw) : null;
  if (gpa !== null && (!Number.isFinite(gpa) || gpa < 0 || gpa > 4)) messages.push('IPK harus 0–4');
  const entryYear = entryRaw ? Number(entryRaw) : null;
  if (entryYear !== null && (!Number.isInteger(entryYear) || entryYear < 1950 || entryYear > today.getFullYear())) messages.push('Tahun masuk tidak valid');
  if (genderRaw && !['L', 'P'].includes(genderRaw)) messages.push('Jenis kelamin diisi L atau P');

  if (messages.length) return { row: rowNo, nim, messages };
  return {
    nim,
    name,
    email: emailRaw || null,
    phone,
    pddiktiCode: code,
    entryYear,
    graduationDate: grad!,
    gpa,
    gender: (genderRaw || null) as 'L' | 'P' | null,
  };
}

export const isRowError = (r: CleanRow | RowError): r is RowError => 'messages' in r;
