import JSZip from 'jszip';
import { SaxesParser } from 'saxes';
import { buildFinalReportDocx, readTemplate } from './report-docx';
import { computeStats, levelCategory, ReportQuestion, ReportRespondent } from './report-stats';

const opt = (pairs: [string, string][]) => pairs.map(([label, value]) => ({ label, value }));
const questions: ReportQuestion[] = [
  { code: 'f8', text: 'Status', type: 'single_choice', sectionTitle: 'Status', options: opt([['Bekerja', '1'], ['Wiraswasta', '3'], ['Studi lanjut', '4'], ['Mencari kerja', '5']]) },
  { code: 'f502', text: 'Masa tunggu', type: 'number', sectionTitle: 'Pekerjaan', options: [] },
  { code: 'f1101', text: 'Jenis', type: 'single_choice', sectionTitle: 'Pekerjaan', options: opt([['Pemerintah', '1'], ['Swasta', '3']]) },
  { code: 'f14', text: 'Relevansi', type: 'single_choice', sectionTitle: 'Pekerjaan', options: opt([['Tidak relevan', '5'], ['Cukup relevan', '3'], ['Sangat relevan', '1']]) },
  { code: 'f4', text: 'Cara mencari', type: 'multiple_choice', sectionTitle: 'Proses', options: opt([['Internet', 'f404'], ['Relasi', 'f411']]) },
  { code: 'f1761', text: 'Kompetensi yang dikuasai saat lulus: Etika', type: 'single_choice', sectionTitle: 'Kompetensi', options: opt([['Sangat rendah', '1'], ['Tinggi', '4'], ['Sangat tinggi', '5']]) },
  { code: null, text: 'Layanan alumni', type: 'single_choice', sectionTitle: 'Kepuasan layanan', options: opt([['Puas', 'p'], ['Tidak puas', 't']]) },
];

function respondent(gender: 'L' | 'P' | null, a: Record<string, string[] | number>, byText: Record<string, string[]> = {}): ReportRespondent {
  const answers: ReportRespondent['answers'] = new Map();
  for (const [code, v] of Object.entries(a)) answers.set(code, typeof v === 'number' ? { values: [], number: v, text: null } : { values: v, number: null, text: null });
  return { nim: '1', name: 'A', gender, studyProgramId: '10', graduationYear: 2025, answers, byText: new Map(Object.entries(byText)) };
}

const respondents = [
  respondent('L', { f8: ['1'], f502: 0, f1101: ['3'], f14: ['1'], f4: ['f404', 'f411'], f1761: ['5'] }, { 'Layanan alumni': ['p'] }),
  respondent('P', { f8: ['1'], f502: 5, f1101: ['1'], f14: ['5'], f4: ['f404'], f1761: ['4'] }, { 'Layanan alumni': ['t'] }),
  respondent('P', { f8: ['3'], f502: 14, f1761: ['1'] }),
  respondent(null, { f8: ['5'] }),
];
const stats = computeStats({ questions, respondents, programs: [{ id: '10', label: '55301 - D4 Teknik Informatika', targets: 8 }] });

describe('laporan akhir: perhitungan', () => {
  it('responden, populasi, dan tingkat respons', () => {
    expect(stats.respondents).toBe(4);
    expect(stats.population).toBe(8);
    expect(stats.responseRate).toBe(50);
    expect(stats.gender.rows.map((r) => r.count)).toEqual([1, 2, 1]);
  });

  it('status pekerjaan dari F8', () => {
    expect(stats.working).toBe(2);
    expect(stats.entrepreneur).toBe(1);
    expect(stats.seeking).toBe(1);
    expect(stats.status.rows.find((r) => r.label === 'Bekerja')).toEqual({ label: 'Bekerja', count: 2, percent: 50 });
  });

  it('masa tunggu F502 untuk bekerja & wiraswasta: 0 = sebelum lulus', () => {
    expect(stats.waiting.total).toBe(3);
    expect(stats.waiting.rows.map((r) => r.count)).toEqual([1, 0, 1, 0, 1]);
  });

  it('keselarasan horizontal hanya alumni bekerja; relevan = nilai 1–3', () => {
    expect(stats.horizontal.dist.total).toBe(2);
    expect(stats.horizontal.alignedPercent).toBe(50);
    expect(stats.horizontal.category).toBe('Cukup');
  });

  it('cara mencari kerja (jawaban ganda) dipersen terhadap responden yang menjawab', () => {
    expect(stats.jobInfo.rows[0]).toEqual({ label: 'Internet', count: 2, percent: 100 });
  });

  it('kompetensi: kolom Sangat tinggi..Sangat rendah dan persen ST+T', () => {
    expect(stats.competencies[0]).toMatchObject({ name: 'Etika', counts: [1, 1, 0, 0, 1], total: 3, highPercent: 66.7, category: 'Tinggi' });
  });

  it('bagian kepuasan buatan kampus ikut dihitung', () => {
    expect(stats.satisfaction[0].dist.rows.map((r) => r.count)).toEqual([1, 1]);
  });

  it('kategori capaian mengikuti contoh template', () => {
    expect(levelCategory(91.8)).toBe('Sangat Tinggi');
    expect(levelCategory(76.4)).toBe('Tinggi');
    expect(levelCategory(44.1)).toBe('Cukup');
    expect(levelCategory(72.9, 'baik')).toBe('Baik');
  });
});

describe('laporan akhir: berkas Word dari template', () => {
  it('menghasilkan .docx dengan XML valid, sampul terisi, dan isi BAB', async () => {
    const buffer = await buildFinalReportDocx(
      readTemplate(),
      {
        institution: 'Politeknik TEDC',
        academicYear: '2025/2026',
        scopeLabel: 'Program Studi D4 Teknik Informatika & <Uji>',
        graduationYears: '2025',
        periodName: 'Tracer 2026',
        startsAt: new Date('2026-02-01'),
        endsAt: new Date('2026-06-30'),
        link: 'https://tracer.example/tracer',
        generatedAt: new Date('2026-12-01'),
      },
      stats,
      [{ nim: '1', name: 'A', program: 'D4 TI', graduationYear: 2025, status: 'Bekerja', organization: 'PT X', waitingMonths: 0, location: 'Kota Bandung (026000), Jawa Barat (020000)' }],
    );
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file('word/document.xml')!.async('string');
    const parser = new SaxesParser();
    expect(() => parser.write(xml).close()).not.toThrow();
    expect(xml).toContain('2025/2026');
    expect(xml).not.toContain('………');
    expect(xml).toContain('PROGRAM STUDI D4 TEKNIK INFORMATIKA &amp; &lt;UJI&gt;');
    for (const t of ['BAB I', 'BAB II', 'BAB III', '3.2 SARAN', 'Kompetensi Lulusan', 'LAMPIRAN', 'Kota Bandung (026000)']) expect(xml).toContain(t);
    expect(xml.match(/<w:sectPr/g)).toHaveLength(4);
    expect(await zip.file('word/settings.xml')!.async('string')).toContain('w:updateFields');
  });
});
