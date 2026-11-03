import { cleanProvinceName, provinceKey, regionLevelOf } from './region';

describe('nama provinsi master wilayah vs UMP', () => {
  it('nama Kemdiktisaintek dan isian UMP menghasilkan kunci yang sama', () => {
    expect(provinceKey('Prov. D.K.I. Jakarta')).toBe(provinceKey('DKI Jakarta'));
    expect(provinceKey('Prov. D.I. Yogyakarta')).toBe(provinceKey('DI Yogyakarta'));
    expect(provinceKey('Prov. Kep. Riau')).toBe(provinceKey('Kepulauan Riau'));
    expect(provinceKey('Prov. Jawa Barat')).toBe(provinceKey('jawa  barat'));
    expect(provinceKey('Prov. Jawa Barat')).not.toBe(provinceKey('Jawa Tengah'));
  });

  it('awalan "Prov." dibuang untuk riwayat karier', () => {
    expect(cleanProvinceName('Prov. D.K.I. Jakarta')).toBe('D.K.I. Jakarta');
    expect(cleanProvinceName('Jawa Barat')).toBe('Jawa Barat');
  });

  it('jenis isian wilayah dibaca dari validation', () => {
    expect(regionLevelOf({ region: 'regency' })).toBe('regency');
    expect(regionLevelOf({ min: 0 })).toBeNull();
    expect(regionLevelOf(null)).toBeNull();
  });
});
