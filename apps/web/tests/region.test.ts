import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanProvinceName, sameRegionName } from '../src/lib/region.ts';

test('cleanProvinceName membuang awalan Prov.', () => {
  assert.equal(cleanProvinceName('Prov. Jawa Barat'), 'Jawa Barat');
  assert.equal(cleanProvinceName('Provinsi Bali'), 'Bali');
});

test('sameRegionName mencocokkan isian lama dengan master', () => {
  assert.ok(sameRegionName('Prov. D.K.I. Jakarta', 'DKI Jakarta'));
  assert.ok(sameRegionName('Prov. Kep. Riau', 'Kepulauan Riau'));
  assert.ok(sameRegionName('Kab. Bandung', 'kabupaten bandung'));
  assert.ok(!sameRegionName('Kota Bandung', 'Kab. Bandung'));
});
