import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capPerGroup, filterByText, isSettled, matchPages, normalizeNeedle, searchUrl, shouldSearch, sourcesFor, type SearchHit } from '../src/lib/globalSearch.ts';

test('shouldSearch menolak kata kunci kosong, spasi saja, dan satu huruf', () => {
  assert.equal(shouldSearch(''), false);
  assert.equal(shouldSearch('   '), false);
  assert.equal(shouldSearch('  a '), false);
  assert.equal(shouldSearch('ab'), true);
});

test('normalizeNeedle merapikan spasi dan huruf besar', () => {
  assert.equal(normalizeNeedle('  Data   ALUMNI '), 'data alumni');
});

test('matchPages mencocokkan label menu tanpa membedakan huruf besar', () => {
  const hits = matchPages(
    [
      { to: '/lowongan', label: 'Lowongan' },
      { to: '/pesan', label: 'Pesan' },
    ],
    'low',
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].to, '/lowongan');
  assert.equal(hits[0].group, 'Halaman');
  assert.equal(hits[0].key, 'page:/lowongan');
});

test('sourcesFor alumni: lowongan hanya setelah tracer selesai DAN profil lengkap', () => {
  assert.deepEqual(sourcesFor({ role: 'alumni', tracerCompleted: true, portalOpen: true }), ['jobs']);
  // Tracer selesai tapi profil belum lengkap: portal masih terkunci.
  assert.deepEqual(sourcesFor({ role: 'alumni', tracerCompleted: true, portalOpen: false }), []);
  assert.deepEqual(sourcesFor({ role: 'alumni', tracerCompleted: false, portalOpen: false }), []);
});

test('sourcesFor perusahaan: hanya yang sudah approved', () => {
  assert.deepEqual(sourcesFor({ role: 'employer', companyStatus: 'approved' }), ['employerJobs']);
  assert.deepEqual(sourcesFor({ role: 'employer', companyStatus: 'pending' }), []);
  assert.deepEqual(sourcesFor({ role: 'employer', companyStatus: null }), []);
});

test('sourcesFor admin: alumni & perusahaan hanya untuk cakupan universitas', () => {
  assert.deepEqual(sourcesFor({ role: 'admin_tracer', adminScope: 'terbatas' }), []);
  assert.deepEqual(sourcesFor({ role: 'admin_tracer', adminScope: 'universitas' }), ['alumni', 'companies']);
  assert.deepEqual(sourcesFor({ role: 'super_admin', adminScope: 'universitas' }), ['alumni', 'companies']);
});

test('sourcesFor: akun yang wajib atur keamanan tidak boleh memanggil API apa pun', () => {
  for (const role of ['alumni', 'employer', 'admin_tracer', 'super_admin'] as const) {
    const base = { role, tracerCompleted: true, companyStatus: 'approved', adminScope: 'universitas' };
    assert.deepEqual(sourcesFor({ ...base, twoFactorSetupRequired: true }), [], `${role} 2FA`);
    assert.deepEqual(sourcesFor({ ...base, mustChangePassword: true }), [], `${role} sandi sementara`);
  }
});

test('capPerGroup memotong tiap grup ke batas dan mempertahankan urutan', () => {
  const hit = (group: SearchHit['group'], i: number): SearchHit => ({ key: `${group}${i}`, group, title: `${group}${i}`, to: '/x' });
  const hits = [...Array.from({ length: 7 }, (_, i) => hit('Alumni', i)), hit('Lowongan', 0), hit('Lowongan', 1)];
  const capped = capPerGroup(hits);
  assert.equal(capped.filter((h) => h.group === 'Alumni').length, 5);
  assert.equal(capped.filter((h) => h.group === 'Lowongan').length, 2);
  assert.deepEqual(
    capped.filter((h) => h.group === 'Alumni').map((h) => h.key),
    ['Alumni0', 'Alumni1', 'Alumni2', 'Alumni3', 'Alumni4'],
  );
});

test('filterByText melewati field kosong dan tidak membedakan huruf besar', () => {
  const rows = [{ n: 'Budi' }, { n: null }, { n: 'Sari' }];
  assert.deepEqual(filterByText(rows, 'BUD', (r) => [r.n]), [{ n: 'Budi' }]);
});

test('searchUrl meng-encode kata kunci dan memangkas spasi', () => {
  assert.equal(searchUrl('alumni', 'a&b=c'), '/admin/alumni?q=a%26b%3Dc');
  assert.equal(searchUrl('jobs', '  web '), '/alumni/jobs?q=web');
  assert.equal(searchUrl('jobs', '100%?'), '/alumni/jobs?q=100%25%3F');
});

test('isSettled: Enter hanya boleh membuka hasil setelah kata kunci tertunda sama dan tidak ada sumber yang memuat', () => {
  assert.equal(isSettled('joh', 'jo', ['ready']), false, 'kata kunci tertunda belum menyusul');
  assert.equal(isSettled('joh', 'joh', ['loading']), false, 'sumber masih memuat');
  assert.equal(isSettled('joh', 'joh', ['ready', 'loading']), false);
  assert.equal(isSettled('joh', 'joh', ['ready', 'error']), true, 'galat bukan memuat');
  assert.equal(isSettled('  Joh ', 'joh', ['ready']), true, 'spasi dan huruf besar dinormalkan');
  assert.equal(isSettled('j', 'j', []), true, 'di bawah 2 huruf hanya halaman, langsung stabil');
  assert.equal(isSettled('joh', 'joh', []), true, 'tanpa sumber data tidak ada yang ditunggu');
});
