import type { ExportSourceType } from '@prisma/client';

export interface MappingColumn {
  columnOrder: number;
  columnHeader: string;
  sourceType: ExportSourceType;
  sourceKey: string | null;
  valueMap: Record<string, string> | null;
  isRequired: boolean;
}

export interface ExportRecord {
  alumni: Record<string, string | number | null>;
  /** Per kode Kemdikti; pilihan ganda = nilai opsi dipisah `;`. */
  answers: Record<string, string | null>;
  iku: Record<string, string | number | boolean | null>;
}

export type Formatter = (record: ExportRecord, ctx: Record<string, string>) => string | number | null;

/** Formula khusus yang tidak bisa dinyatakan lewat pemetaan langsung. Tambah di sini, rujuk lewat source_key. */
export const FORMATTERS: Record<string, Formatter> = {
  kode_pt: (_r, ctx) => ctx.kode_pt ?? null,
  tahun_lulus: (r) => r.alumni.graduation_year,
  nama_kapital: (r) => (r.alumni.name ? String(r.alumni.name).toUpperCase() : null),
  bekerja_layak: (r) => (r.iku.counts_for_iku1 === null ? null : r.iku.counts_for_iku1 ? '1' : '0'),
};

export interface BuiltExport {
  header: string[];
  rows: (string | number | null)[][];
  warnings: { row: number; nim: string; columns: string[] }[];
}

/**
 * `f8` → jawaban apa adanya. `f4:f401` → kolom 0/1 untuk satu opsi pilihan ganda;
 * kosong bila pertanyaannya tidak tampil untuk alumni ini.
 */
export function questionValue(answers: Record<string, string | null>, key: string): string | null {
  const [code, option] = key.split(':');
  const raw = answers[code] ?? null;
  if (!option) return raw;
  if (raw === null) return null;
  return raw.split(';').includes(option) ? '1' : '0';
}

/** Urutan & header persis mengikuti pemetaan versi aktif; nilai kosong untuk kolom wajib menjadi peringatan, bukan dibuang. */
export function buildExport(mappings: MappingColumn[], records: ExportRecord[], ctx: Record<string, string> = {}): BuiltExport {
  const cols = [...mappings].sort((a, b) => a.columnOrder - b.columnOrder);
  const header = cols.map((c) => c.columnHeader);
  const warnings: BuiltExport['warnings'] = [];
  const rows = records.map((record, i) => {
    const missing: string[] = [];
    const row = cols.map((c) => {
      let value: string | number | boolean | null = null;
      const key = c.sourceKey ?? '';
      if (c.sourceType === 'alumni_field') value = record.alumni[key] ?? null;
      else if (c.sourceType === 'question_code') value = questionValue(record.answers, key);
      else if (c.sourceType === 'iku_field') value = record.iku[key] ?? null;
      else if (c.sourceType === 'constant') value = key;
      else if (c.sourceType === 'formula') value = FORMATTERS[key]?.(record, ctx) ?? null;
      if (typeof value === 'boolean') value = value ? '1' : '0';
      if (value !== null && c.valueMap) value = c.valueMap[String(value)] ?? value;
      if ((value === null || value === '') && c.isRequired) missing.push(c.columnHeader);
      return value === '' ? null : (value as string | number | null);
    });
    if (missing.length) warnings.push({ row: i + 2, nim: String(record.alumni.nim ?? ''), columns: missing });
    return row;
  });
  return { header, rows, warnings };
}
