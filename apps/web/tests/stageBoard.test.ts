import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStageBoard } from '../src/pages/employer/stageColumns.ts';

const STAGES = ['applied', 'reviewed', 'interview', 'hired'] as const;
type S = (typeof STAGES)[number];
const job = (id: string, title: string, applicationCounts: Partial<Record<S, number>>) => ({ id, title, applicationCounts });

test('satu kolom per tahap, berurutan sesuai daftar tahap, dengan total yang benar', () => {
  const board = buildStageBoard(
    [job('1', 'Backend', { applied: 3, interview: 1 }), job('2', 'Frontend', { applied: 2, hired: 1 })],
    STAGES,
  );
  assert.deepEqual(board.map((c) => c.status), ['applied', 'reviewed', 'interview', 'hired']);
  assert.deepEqual(board.map((c) => c.total), [5, 0, 1, 1]);
});

test('lowongan tanpa pelamar tidak muncul di kolom mana pun dan tidak membuat NaN', () => {
  const board = buildStageBoard([job('1', 'Kosong', {})], STAGES);
  for (const col of board) {
    assert.deepEqual(col.jobs, []);
    assert.equal(col.total, 0);
  }
});

test('kunci status yang hilang dihitung 0 dan lowongan hitungan 0 dihilangkan dari kolomnya', () => {
  const board = buildStageBoard([job('1', 'Backend', { applied: 2, reviewed: 0 })], STAGES);
  assert.deepEqual(board[0].jobs, [{ id: '1', title: 'Backend', count: 2 }]);
  assert.deepEqual(board[1].jobs, []);
});

test('dalam kolom, hitungan terbanyak dulu lalu judul menaik', () => {
  const board = buildStageBoard(
    [job('1', 'Zeta', { applied: 2 }), job('2', 'Alfa', { applied: 2 }), job('3', 'Beta', { applied: 5 })],
    STAGES,
  );
  assert.deepEqual(board[0].jobs.map((j) => j.title), ['Beta', 'Alfa', 'Zeta']);
});

test('daftar lowongan kosong menghasilkan semua kolom kosong', () => {
  const board = buildStageBoard([], STAGES);
  assert.equal(board.length, 4);
  assert.ok(board.every((c) => c.total === 0 && c.jobs.length === 0));
});
