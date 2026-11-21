import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contrastRatio, parseTokenBlock } from './contrast.mjs';

const cssPath = fileURLToPath(new URL('../apps/web/src/index.css', import.meta.url));
const css = readFileSync(cssPath, 'utf8');

const themes = {
  terang: { ...parseTokenBlock(css, ':root'), ...parseTokenBlock(css, '.app-theme') },
  gelap: { ...parseTokenBlock(css, ":root[data-theme='dark']"), ...parseTokenBlock(css, ":root[data-theme='dark'] .app-theme") },
};

// [teks/depan, latar, ambang, keterangan]
const TEXT = 4.5;
const NON_TEXT = 3;
const PAIRS = [
  ['brand-strong', 'panel', TEXT, 'tautan dan teks aksen di panel'],
  ['brand-strong', 'page', TEXT, 'tautan dan teks aksen di halaman'],
  ['brand-deep', 'brand-soft', TEXT, 'teks di atas tint aksen'],
  ['on-brand', 'brand-strong', TEXT, 'pill menu, kartu fokus, tombol aksen'],
  ['on-primary', 'primary', TEXT, 'tombol utama'],
  ['success', 'panel', TEXT, 'teks sukses di panel'],
  ['success', 'page', TEXT, 'teks sukses di halaman'],
  ['warn', 'panel', TEXT, 'lencana tracer di atas panel'],
  ['success', 'success-soft', TEXT, 'badge sukses'],
  ['warn', 'warn-soft', TEXT, 'badge peringatan'],
  ['error', 'error-soft', TEXT, 'badge galat'],
  ['ink', 'panel', TEXT, 'teks utama'],
  ['steel', 'panel', TEXT, 'teks sekunder'],
  ['brand', 'panel', NON_TEXT, 'isian batang grafik dan titik'],
  ['brand-deep', 'page', NON_TEXT, 'cincin fokus'],
];

let failed = 0;
for (const [name, tokens] of Object.entries(themes)) {
  for (const [fg, bg, min, note] of PAIRS) {
    if (!tokens[fg] || !tokens[bg]) {
      failed++;
      console.log(`GAGAL  [${name}] ${fg} / ${bg}: token tidak ditemukan (${note})`);
      continue;
    }
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    const ok = ratio >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'lulus ' : 'GAGAL '} [${name}] ${fg} / ${bg}: ${ratio.toFixed(2)} (min ${min}) ${note}`);
  }
}

if (failed) {
  console.error(`\n${failed} pasangan warna tidak memenuhi kontras.`);
  process.exit(1);
}
console.log('\nSemua pasangan warna memenuhi kontras.');
