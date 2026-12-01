import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waNumber, whatsappLink } from '../src/lib/whatsapp.ts';

test('waNumber menormalkan nomor Indonesia ke 62…', () => {
  assert.equal(waNumber('0812-3456-7890'), '6281234567890');
  assert.equal(waNumber('+62 812 3456 7890'), '6281234567890');
  assert.equal(waNumber('6281234567890'), '6281234567890');
  assert.equal(waNumber('81234567890'), '6281234567890');
});

test('waNumber menolak nomor kosong atau tidak masuk akal', () => {
  assert.equal(waNumber(null), null);
  assert.equal(waNumber(''), null);
  assert.equal(waNumber('12345'), null);
  assert.equal(waNumber('-'), null);
});

test('whatsappLink memakai wa.me dengan pesan pembuka ter-encode', () => {
  assert.equal(whatsappLink('08123456789'), 'https://wa.me/628123456789');
  assert.equal(whatsappLink('08123456789', 'Halo Budi & tim'), 'https://wa.me/628123456789?text=Halo%20Budi%20%26%20tim');
});
