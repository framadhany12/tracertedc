/**
 * Perhitungan isi Laporan Akhir Tracer Study (template TRACER-01) dari jawaban kuesioner.
 * Murni (tanpa DB) supaya bisa diuji. Semua tabel dibaca dari KODE pertanyaan Kemdiktisaintek
 * (f8, f502, f1101, f5d, f14, f15, f4, f1761…), jadi tetap jalan walau admin mengubah teks/urutan kuesioner.
 */

export interface ReportOption {
  value: string;
  label: string;
}

export interface ReportQuestion {
  code: string | null;
  text: string;
  type: string;
  sectionTitle: string;
  options: ReportOption[];
}

/** Satu responden (respons berstatus selesai). Jawaban per kode: nilai opsi, angka, atau teks. */
export interface ReportRespondent {
  nim: string;
  name: string;
  gender: 'L' | 'P' | null;
  studyProgramId: string;
  graduationYear: number;
  answers: Map<string, { values: string[]; number: number | null; text: string | null }>;
  /** Jawaban pertanyaan tanpa kode (mis. bagian kepuasan buatan kampus), per teks pertanyaan. */
  byText: Map<string, string[]>;
}

export interface ReportProgram {
  id: string;
  label: string; // "55301 - D4 Teknik Informatika"
  targets: number;
}

export interface Row {
  label: string;
  count: number;
  /** Persen terhadap total tabel (1 desimal), null bila tabel tidak menampilkan persen. */
  percent: number | null;
}

export interface Distribution {
  rows: Row[];
  total: number;
}

export interface CompetencyRow {
  name: string;
  counts: [number, number, number, number, number]; // Sangat tinggi, Tinggi, Cukup, Rendah, Sangat rendah
  total: number;
  /** % Sangat tinggi + Tinggi terhadap yang menjawab. */
  highPercent: number;
  category: string;
}

export interface ReportStats {
  population: number;
  respondents: number;
  responseRate: number;
  gender: Distribution;
  programs: Distribution;
  status: Distribution;
  working: number;
  entrepreneur: number;
  studying: number;
  seeking: number;
  waiting: Distribution;
  companyType: Distribution;
  companyScope: Distribution;
  horizontal: { dist: Distribution; alignedPercent: number | null; category: string | null };
  vertical: { dist: Distribution; alignedPercent: number | null; category: string | null };
  jobInfo: Distribution;
  competencies: CompetencyRow[];
  satisfaction: { question: string; dist: Distribution }[];
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

/** Kategori capaian, sama dengan contoh di template (91,8% Sangat Tinggi; 76,4% Tinggi; 44,1% Cukup). */
export function levelCategory(percent: number, scale: 'tinggi' | 'baik' = 'tinggi') {
  const words = scale === 'tinggi' ? ['Sangat Tinggi', 'Tinggi', 'Cukup', 'Rendah'] : ['Sangat Baik', 'Baik', 'Cukup', 'Kurang'];
  if (percent >= 80) return words[0];
  if (percent >= 60) return words[1];
  if (percent >= 40) return words[2];
  return words[3];
}

function distribution(entries: [string, number][], withPercent: boolean): Distribution {
  const total = entries.reduce((s, [, c]) => s + c, 0);
  return { rows: entries.map(([label, count]) => ({ label, count, percent: withPercent ? pct(count, total) : null })), total };
}

/** Hitung jawaban pilihan untuk satu kode, urut sesuai opsi kuesioner; opsi kosong tetap tampil (0). */
function tally(respondents: ReportRespondent[], question: ReportQuestion | undefined, filter: (r: ReportRespondent) => boolean = () => true) {
  if (!question) return [] as [string, number][];
  const counts = new Map(question.options.map((o) => [o.value, 0]));
  for (const r of respondents.filter(filter)) {
    for (const v of r.answers.get(question.code!)?.values ?? []) if (counts.has(v)) counts.set(v, counts.get(v)! + 1);
  }
  return question.options.map((o) => [o.label, counts.get(o.value)!] as [string, number]);
}

const ACTIVITY = { bekerja: '1', wiraswasta: '3', studi: '4', mencari: '5' };

/** Kode kompetensi "saat lulus" (F1761, F1763, …): yang dinilai alumni untuk dirinya sendiri. */
export const COMPETENCY_CODES = ['f1761', 'f1763', 'f1765', 'f1767', 'f1769', 'f1771', 'f1773', 'f1775', 'f1777', 'f1779', 'f1781'];

/**
 * Masa tunggu dari F502 (bulan). Bantuan isian F502: "Tulis 0 jika Anda sudah bekerja sebelum lulus".
 * Pengelompokan mengikuti Tabel 4 template.
 */
export const WAITING_BUCKETS: [string, (m: number) => boolean][] = [
  ['Sebelum lulus', (m) => m <= 0],
  ['Kurang dari 3 bulan setelah lulus', (m) => m > 0 && m <= 3],
  ['Lebih dari 3 bulan setelah lulus', (m) => m > 3 && m <= 6],
  ['Lebih dari 6 bulan setelah lulus', (m) => m > 6 && m <= 12],
  ['Lebih dari 12 bulan setelah lulus', (m) => m > 12],
];

export function computeStats(input: {
  questions: ReportQuestion[];
  respondents: ReportRespondent[];
  programs: ReportProgram[];
}): ReportStats {
  const { respondents, programs } = input;
  // Kode yang sama bisa muncul di beberapa bagian (bekerja/wiraswasta); opsinya sama, ambil yang pertama.
  const byCode = new Map<string, ReportQuestion>();
  for (const q of input.questions) if (q.code && !byCode.has(q.code)) byCode.set(q.code, q);
  const activity = (r: ReportRespondent) => r.answers.get('f8')?.values[0] ?? null;
  const isWorking = (r: ReportRespondent) => activity(r) === ACTIVITY.bekerja;
  const isWorkingOrOwn = (r: ReportRespondent) => activity(r) === ACTIVITY.bekerja || activity(r) === ACTIVITY.wiraswasta;

  const population = programs.reduce((s, p) => s + p.targets, 0);
  const count = (v: string) => respondents.filter((r) => activity(r) === v).length;

  const genderCounts: [string, number][] = [
    ['Laki-laki', respondents.filter((r) => r.gender === 'L').length],
    ['Perempuan', respondents.filter((r) => r.gender === 'P').length],
  ];
  const unknownGender = respondents.filter((r) => !r.gender).length;
  if (unknownGender) genderCounts.push(['Tidak tercatat', unknownGender]);

  const perProgram = new Map<string, number>();
  for (const r of respondents) perProgram.set(r.studyProgramId, (perProgram.get(r.studyProgramId) ?? 0) + 1);

  const statusEntries = tally(respondents, byCode.get('f8'));
  const noStatus = respondents.filter((r) => !activity(r)).length;
  if (noStatus) statusEntries.push(['Tidak menjawab', noStatus]);

  const waitingValues = respondents.filter(isWorkingOrOwn).map((r) => r.answers.get('f502')?.number).filter((m): m is number => m !== null && m !== undefined);
  const waiting = distribution(
    WAITING_BUCKETS.map(([label, test]) => [label, waitingValues.filter(test).length]),
    true,
  );

  const aligned = (code: string, good: string[]) => {
    const q = byCode.get(code);
    const dist = distribution(tally(respondents, q, isWorking), true);
    if (!q || !dist.total) return { dist, alignedPercent: null, category: null };
    const hits = respondents.filter(isWorking).filter((r) => good.includes(r.answers.get(code)?.values[0] ?? '')).length;
    const alignedPercent = pct(hits, dist.total);
    return { dist, alignedPercent, category: levelCategory(alignedPercent, 'baik') };
  };

  const jobInfoEntries = tally(respondents, byCode.get('f4')).sort((a, b) => b[1] - a[1]);
  const jobInfoRespondents = respondents.filter((r) => (r.answers.get('f4')?.values.length ?? 0) > 0).length;

  const competencies: CompetencyRow[] = COMPETENCY_CODES.flatMap((code) => {
    const q = byCode.get(code);
    if (!q) return [];
    const counts: CompetencyRow['counts'] = [0, 0, 0, 0, 0];
    for (const r of respondents) {
      const v = Number(r.answers.get(code)?.values[0]);
      if (v >= 1 && v <= 5) counts[5 - v] += 1; // nilai 5 = sangat tinggi → kolom pertama
    }
    const total = counts.reduce((s, c) => s + c, 0);
    const highPercent = pct(counts[0] + counts[1], total);
    return [{ name: q.text.replace(/^.*?:\s*/, ''), counts, total, highPercent, category: levelCategory(highPercent) }];
  });

  // Bagian kepuasan buatan kampus (judul bagian memuat "kepuasan"), dihitung per pertanyaan pilihan tunggal.
  const satisfaction = input.questions
    .filter((q) => /kepuasan/i.test(q.sectionTitle) && q.type === 'single_choice')
    .map((q) => {
      const key = q.code ?? q.text;
      const counts = new Map(q.options.map((o) => [o.value, 0]));
      for (const r of respondents) {
        const values = q.code ? (r.answers.get(q.code)?.values ?? []) : (r.byText.get(key) ?? []);
        for (const v of values) if (counts.has(v)) counts.set(v, counts.get(v)! + 1);
      }
      return { question: q.text, dist: distribution(q.options.map((o) => [o.label, counts.get(o.value)!]), true) };
    });

  return {
    population,
    respondents: respondents.length,
    responseRate: pct(respondents.length, population),
    gender: distribution(genderCounts, false),
    programs: distribution(
      programs.map((p) => [p.label, perProgram.get(p.id) ?? 0]),
      false,
    ),
    status: distribution(statusEntries, true),
    working: count(ACTIVITY.bekerja),
    entrepreneur: count(ACTIVITY.wiraswasta),
    studying: count(ACTIVITY.studi),
    seeking: count(ACTIVITY.mencari),
    waiting,
    companyType: distribution(tally(respondents, byCode.get('f1101'), isWorking), true),
    companyScope: distribution(tally(respondents, byCode.get('f5d'), isWorkingOrOwn), true),
    // F14: 1 sangat relevan, 2 relevan, 3 cukup relevan. F15: 1 lebih tinggi, 2 tingkat yang sama.
    horizontal: aligned('f14', ['1', '2', '3']),
    vertical: aligned('f15', ['1', '2']),
    jobInfo: { rows: jobInfoEntries.map(([label, c]) => ({ label, count: c, percent: pct(c, jobInfoRespondents) })), total: jobInfoRespondents },
    competencies,
    satisfaction,
  };
}
