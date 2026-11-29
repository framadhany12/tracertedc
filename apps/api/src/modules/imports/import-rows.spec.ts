import { isRowError, validateRow } from './import-rows';

const codes = new Set(['55201']);
const today = new Date('2026-11-02T00:00:00Z');

describe('validateRow', () => {
  it('normalizes a valid row', () => {
    const r = validateRow(
      { nim: '2021550010', nama: 'A', email: 'A@X.ID', no_hp: '0812-3456-7890', kode_prodi: '55201', tanggal_lulus: '20/08/2025', ipk: '3,5' },
      2,
      codes,
      today,
    );
    expect(isRowError(r)).toBe(false);
    if (!isRowError(r)) {
      expect(r.email).toBe('a@x.id');
      expect(r.phone).toBe('6281234567890');
      expect(r.graduationDate).toBe('2025-08-20');
      expect(r.gpa).toBe(3.5);
    }
  });

  it('collects every problem in a row', () => {
    const r = validateRow({ nim: '', email: 'bukan-email', kode_prodi: '99999', tanggal_lulus: '2027-01-01', ipk: '5' }, 3, codes, today);
    expect(isRowError(r) && r.messages.length).toBe(6);
  });

  it('allows rows without any contact', () => {
    const r = validateRow({ nim: '1', nama: 'B', kode_prodi: '55201', tanggal_lulus: '2025-08-20' }, 4, codes, today);
    expect(isRowError(r)).toBe(false);
  });

  describe('password column', () => {
    const base = { nim: '1', nama: 'B', kode_prodi: '55201', tanggal_lulus: '2025-08-20' };

    it('is optional: empty means the default initial password', () => {
      const r = validateRow({ ...base, password: '  ' }, 5, codes, today);
      expect(!isRowError(r) && r.password).toBeNull();
    });

    it('keeps a valid custom password', () => {
      const r = validateRow({ ...base, password: 'Alumni2025' }, 6, codes, today);
      expect(!isRowError(r) && r.password).toBe('Alumni2025');
    });

    it.each(['pendek1', 'tanpaangka', '12345678'])('rejects weak password %s', (password) => {
      const r = validateRow({ ...base, password }, 7, codes, today);
      expect(isRowError(r) && r.messages.join()).toMatch(/Password minimal 8 karakter/);
    });
  });
});
