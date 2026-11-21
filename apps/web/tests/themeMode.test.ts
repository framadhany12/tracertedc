import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_MODE, parseStoredMode } from '../src/lib/themeMode.ts';

test('tanpa pilihan tersimpan, bawaannya gelap', () => {
  assert.equal(DEFAULT_MODE, 'dark');
  assert.equal(parseStoredMode(null), 'dark');
});

test('pilihan terang, gelap, dan sistem dihormati apa adanya', () => {
  assert.equal(parseStoredMode('light'), 'light');
  assert.equal(parseStoredMode('dark'), 'dark');
  assert.equal(parseStoredMode('system'), 'system');
});

test('nilai tersimpan yang tidak dikenal atau kosong jatuh ke gelap', () => {
  assert.equal(parseStoredMode('ungu'), 'dark');
  assert.equal(parseStoredMode(''), 'dark');
});
