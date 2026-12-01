import { cleanProvinceName, provinceKey, regionCodeIndex, regionLevelOf } from './region';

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

describe('regionCodeIndex: kode wilayah dari nama isian', () => {
  const idx = regionCodeIndex(
    [{ code: '020000', name: 'Prov. Jawa Barat' }, { code: '010000', name: 'Prov. D.K.I. Jakarta' }],
    [
      { code: '020500', provinceCode: '020000', name: 'Kab. Bandung' },
      { code: '026000', provinceCode: '020000', name: 'Kota Bandung' },
    ],
  );
  it('provinsi dicocokkan tanpa awalan dan titik', () => {
    expect(idx.provinceCode('Jawa Barat')).toBe('020000');
    expect(idx.provinceCode('DKI Jakarta')).toBe('010000');
    expect(idx.provinceCode('Atlantis')).toBeNull();
  });
  it('kab/kota dicari di dalam provinsinya; Kab. = Kabupaten', () => {
    expect(idx.regencyCode('Jawa Barat', 'Kabupaten Bandung')).toBe('020500');
    expect(idx.regencyCode('Jawa Barat', 'Kota Bandung')).toBe('026000');
    expect(idx.regencyCode('DKI Jakarta', 'Kota Bandung')).toBeNull();
    expect(idx.regencyCode(null, 'Kota Bandung')).toBeNull();
  });
});
