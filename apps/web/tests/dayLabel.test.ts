import assert from 'node:assert/strict';
import { test } from 'node:test';
import { greetingFor, todayLabel } from '../src/lib/dayLabel.ts';

test('todayLabel menulis hari, tanggal, bulan, dan tahun dalam bahasa Indonesia', () => {
  assert.equal(todayLabel(new Date(2026, 10, 21)), 'Sabtu, 21 November 2026');
});

test('greetingFor: pagi dari jam 4 sampai 10', () => {
  for (const h of [4, 10]) assert.equal(greetingFor(new Date(2026, 10, 21, h)), 'Selamat pagi');
});

test('greetingFor: siang dari jam 11 sampai 14', () => {
  for (const h of [11, 14]) assert.equal(greetingFor(new Date(2026, 10, 21, h)), 'Selamat siang');
});

test('greetingFor: sore dari jam 15 sampai 17', () => {
  for (const h of [15, 17]) assert.equal(greetingFor(new Date(2026, 10, 21, h)), 'Selamat sore');
});

test('greetingFor: malam dari jam 18 sampai 3 pagi', () => {
  for (const h of [18, 23, 0, 3]) assert.equal(greetingFor(new Date(2026, 10, 21, h)), 'Selamat malam');
});
