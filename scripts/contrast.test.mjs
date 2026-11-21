import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastRatio, parseTokenBlock } from './contrast.mjs';

test('hitam di atas putih bernilai 21:1', () => {
  assert.ok(Math.abs(contrastRatio([0, 0, 0], [255, 255, 255]) - 21) < 0.01);
});

test('abu #777 di atas putih tepat di bawah ambang AA 4.5', () => {
  const ratio = contrastRatio([119, 119, 119], [255, 255, 255]);
  assert.ok(ratio > 4.4 && ratio < 4.6, `ratio ${ratio}`);
});

test('urutan argumen tidak mengubah rasio', () => {
  assert.equal(contrastRatio([10, 20, 30], [200, 210, 220]), contrastRatio([200, 210, 220], [10, 20, 30]));
});

test('parseTokenBlock membaca variable RGB dari blok dengan selektor persis', () => {
  const css = ':root { --a: 1 2 3; --b: 4 5 6; } .other { --a: 9 9 9; }';
  assert.deepEqual(parseTokenBlock(css, ':root'), { a: [1, 2, 3], b: [4, 5, 6] });
});

test('parseTokenBlock mengembalikan objek kosong bila selektor tidak ada', () => {
  assert.deepEqual(parseTokenBlock(':root { --a: 1 2 3; }', '.tidak-ada'), {});
});

test('parseTokenBlock mengabaikan komentar CSS di depan selektor dan di dalam blok', () => {
  const css = '/* Aksen biru: catatan */\n:root {\n  /* gelap */\n  --a: 1 2 3; /* sisi */\n}';
  assert.deepEqual(parseTokenBlock(css, ':root'), { a: [1, 2, 3] });
});

test('parseTokenBlock tidak terganggu pernyataan at-rule sebelum selektor', () => {
  const css = '@tailwind base;\n@tailwind utilities;\n:root { --a: 1 2 3; }';
  assert.deepEqual(parseTokenBlock(css, ':root'), { a: [1, 2, 3] });
});

test('parseTokenBlock tidak mencampur selektor yang hanya mengandung selektor lain', () => {
  const css = ":root[data-theme='dark'] { --a: 7 7 7; } :root { --a: 1 1 1; }";
  assert.deepEqual(parseTokenBlock(css, ':root'), { a: [1, 1, 1] });
});
