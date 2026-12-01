import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgeCounts, menuForUrl, unreadPerMenu } from '../src/lib/navBadges.ts';

const menus = ['/rekrutmen', '/rekrutmen/talenta', '/perusahaan', '/perusahaan/kerja-sama', '/lamaran', '/undangan', '/admin/ekspor'];

test('menuForUrl memilih menu dengan path terpanjang yang cocok', () => {
  assert.equal(menuForUrl('/rekrutmen/lowongan/12', menus), '/rekrutmen');
  assert.equal(menuForUrl('/rekrutmen/talenta', menus), '/rekrutmen/talenta');
  assert.equal(menuForUrl('/perusahaan/kerja-sama?id=3', menus), '/perusahaan/kerja-sama');
  assert.equal(menuForUrl('/perusahaan', menus), '/perusahaan');
  assert.equal(menuForUrl('/perusahaanx', menus), null);
  assert.equal(menuForUrl('/tidak-ada', menus), null);
});

test('unreadPerMenu menjumlahkan notifikasi per menu', () => {
  assert.deepEqual(unreadPerMenu({ '/rekrutmen/lowongan/1': 2, '/rekrutmen/lowongan/2': 1, '/admin/ekspor': 1, '/x': 5 }, menus), { '/rekrutmen': 3, '/admin/ekspor': 1 });
});

test('pending dan notifikasi tidak dijumlah: dipakai angka terbesar', () => {
  // 1 undangan baru = 1 notifikasi + 1 pending → tetap 1.
  assert.deepEqual(badgeCounts({ unreadByUrl: { '/undangan': 1 }, pending: { '/undangan': 1 } }, menus), { '/undangan': 1 });
  // 3 kabar status lamaran belum dilihat, 1 wawancara menunggu konfirmasi → 3.
  assert.deepEqual(badgeCounts({ unreadByUrl: { '/lamaran': 3, '/admin/ekspor': 2 }, pending: { '/lamaran': 1 } }, menus), { '/lamaran': 3, '/admin/ekspor': 2 });
});

test('setelah menu dilihat (notifikasi dibaca) tinggal angka pending; tanpa pending badge hilang', () => {
  assert.deepEqual(badgeCounts({ unreadByUrl: {}, pending: { '/lamaran': 1, '/undangan': 0 } }, menus), { '/lamaran': 1 });
  assert.deepEqual(badgeCounts({ unreadByUrl: {}, pending: {} }, menus), {});
});

test('pending dari klien (mis. tracer belum dikirim) ikut dihitung', () => {
  assert.deepEqual(badgeCounts(undefined, ['/tracer'], { '/tracer': 1 }), { '/tracer': 1 });
});
