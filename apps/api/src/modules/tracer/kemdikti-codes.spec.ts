import { questionValue } from '../exports/export-builder';
import { activityFromAnswer, activityOptionValues, addMonths, relevanceFromAnswer } from './kemdikti-codes';

describe('kode Kemdiktisaintek', () => {
  it('F8: kode dan nilai internal sama-sama dikenali', () => {
    expect(activityFromAnswer('1')).toBe('bekerja');
    expect(activityFromAnswer('3')).toBe('wiraswasta');
    expect(activityFromAnswer('4')).toBe('studi_lanjut');
    expect(activityFromAnswer('5')).toBe('mencari_kerja');
    expect(activityFromAnswer('bekerja')).toBe('bekerja');
    // Belum memungkinkan bekerja: tidak ada riwayat karier.
    expect(activityFromAnswer('2')).toBeNull();
    expect(activityOptionValues('wiraswasta')).toEqual(['wiraswasta', '3']);
  });

  it('F14: lima tingkat dipadatkan ke tiga', () => {
    expect(['1', '2', '3', '4', '5'].map(relevanceFromAnswer)).toEqual(['tinggi', 'tinggi', 'sedang', 'rendah', 'rendah']);
    expect(relevanceFromAnswer('sedang')).toBe('sedang');
    expect(relevanceFromAnswer('9')).toBeNull();
  });

  it('F502: tanggal mulai = tanggal lulus + n bulan, akhir bulan dijaga', () => {
    expect(addMonths(new Date('2025-08-20T00:00:00Z'), 2).toISOString().slice(0, 10)).toBe('2025-10-20');
    expect(addMonths(new Date('2025-08-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2025-09-30');
    expect(addMonths(new Date('2025-08-20T00:00:00Z'), 0).toISOString().slice(0, 10)).toBe('2025-08-20');
  });

  it('kolom pilihan ganda dipecah 0/1, kosong bila pertanyaannya tidak tampil', () => {
    const answers = { f4: 'f404;f411', f8: '1' };
    expect(questionValue(answers, 'f8')).toBe('1');
    expect(questionValue(answers, 'f4:f404')).toBe('1');
    expect(questionValue(answers, 'f4:f401')).toBe('0');
    expect(questionValue(answers, 'f16:f1601')).toBeNull();
  });
});
