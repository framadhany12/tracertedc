import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caretAfterDigits, formatThousands, parseMoney } from '../src/lib/money.ts';

test('formatThousands memberi titik setiap tiga digit', () => {
  assert.equal(formatThousands(''), '');
  assert.equal(formatThousands('950'), '950');
  assert.equal(formatThousands('5000'), '5.000');
  assert.equal(formatThousands('5000000'), '5.000.000');
  assert.equal(formatThousands('12500000'), '12.500.000');
});

test('parseMoney hanya menyimpan digit dari ketikan', () => {
  assert.equal(parseMoney('5.000.000'), '5000000');
  assert.equal(parseMoney('Rp 5.000.000'), '5000000');
  assert.equal(parseMoney('5.0a00'), '5000');
  assert.equal(parseMoney(''), '');
});

test('parseMoney membuang sen di belakang koma alih-alih menggabungkannya', () => {
  assert.equal(parseMoney('Rp 5.000.000,00'), '5000000');
  assert.equal(parseMoney('7.250.000,5'), '7250000');
});

test('parseMoney membuang nol di depan dan membatasi panjang', () => {
  assert.equal(parseMoney('0005000'), '5000');
  assert.equal(parseMoney('0'), '0');
  assert.equal(parseMoney('9'.repeat(20)).length, 15);
});

test('caretAfterDigits menaruh kursor setelah digit yang sama walau titik bertambah', () => {
  // "500000" lalu diketik "0" di akhir -> "5.000.000", kursor di ujung.
  assert.equal(caretAfterDigits('5.000.000', 7), 9);
  // Kursor setelah digit ke-2 pada "12.345" berada sebelum titik.
  assert.equal(caretAfterDigits('12.345', 2), 2);
  // Setelah digit ke-3 melompati titik.
  assert.equal(caretAfterDigits('12.345', 3), 4);
  assert.equal(caretAfterDigits('12.345', 0), 0);
});
