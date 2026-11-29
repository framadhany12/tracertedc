import type { QuestionType } from '@prisma/client';

/**
 * Instrumen Tracer Study Kemdiktisaintek, Periode Pelaporan 2027 (Lulusan 2026).
 * Sumber: tracerstudy.kemdiktisaintek.go.id/panduan-form?periode_pelaporan=3 (dibaca 3 Nov 2026).
 * Nilai opsi = kode resmi, jadi ekspor "kode" tidak perlu tabel konversi.
 *
 * Kode yang sama (F502, F505, F5B, F5D, F5A0–F5A2) dipakai di bagian bekerja, wirausaha, dan studi lanjut
 * dengan kalimat berbeda; syarat tampil memastikan hanya satu yang terisi.
 */

export type Opt = [label: string, value: string];
/** Satu grup = AND; beberapa grup = OR. */
export type ShowIf = { code: string; values: string[] }[][];

export interface QuestionDef {
  code?: string;
  type: QuestionType;
  text: string;
  help?: string;
  required?: boolean;
  options?: Opt[];
  showIf?: ShowIf;
  mapsTo?: string;
  /** `region`: isian memakai kode master wilayah Kemdiktisaintek (lihat prisma/data/master-wilayah.json). */
  validation?: { min?: number; max?: number; region?: 'country' | 'province' | 'regency' };
}

export interface SectionDef {
  title: string;
  description?: string;
  questions: QuestionDef[];
}

const F8 = (...values: string[]): ShowIf => [[{ code: 'f8', values }]];
const BEKERJA = F8('1');
const WIRAUSAHA = F8('3');
const STUDI = F8('4');
const BEKERJA_ATAU_MENCARI: ShowIf = [[{ code: 'f8', values: ['1'] }], [{ code: 'f8', values: ['5'] }]];

const LEVEL_KOMPETENSI: Opt[] = [['Sangat rendah', '1'], ['Rendah', '2'], ['Sedang', '3'], ['Tinggi', '4'], ['Sangat tinggi', '5']];
const PENEKANAN: Opt[] = [['Tidak ada', '5'], ['Kurang', '4'], ['Cukup', '3'], ['Besar', '2'], ['Sangat besar', '1']];
const RUANG_LINGKUP: Opt[] = [['Lokal/Wilayah', '1'], ['Nasional', '2'], ['Multinasional/Internasional', '3']];

/** F5A0 negara; F5A1 provinsi & F5A2 kota/kabupaten hanya bila negaranya Indonesia (kode ID). */
const lokasi = (tempat: string, showIf: ShowIf): QuestionDef[] => {
  const diIndonesia: ShowIf = showIf.map((group) => [...group, { code: 'f5a0', values: ['ID'] }]);
  return [
    { code: 'f5a0', type: 'short_text', text: `Di mana lokasi ${tempat}? Negara`, validation: { region: 'country' }, showIf },
    { code: 'f5a1', type: 'short_text', text: `Di mana lokasi ${tempat}? Provinsi`, mapsTo: 'province', validation: { region: 'province' }, showIf: diIndonesia },
    { code: 'f5a2', type: 'short_text', text: `Di mana lokasi ${tempat}? Kabupaten/kota`, help: 'Pilih provinsi lebih dulu.', validation: { region: 'regency' }, showIf: diIndonesia },
  ];
};

const KOMPETENSI: [string, string, string][] = [
  ['Etika', 'f1761', 'f1762'],
  ['Keahlian berdasarkan bidang ilmu', 'f1763', 'f1764'],
  ['Bahasa Inggris', 'f1765', 'f1766'],
  ['Penggunaan teknologi informasi', 'f1767', 'f1768'],
  ['Komunikasi', 'f1769', 'f1770'],
  ['Kerja sama tim', 'f1771', 'f1772'],
  ['Pengembangan diri', 'f1773', 'f1774'],
  ['Berpikir kritis', 'f1775', 'f1776'],
  ['Kreativitas', 'f1777', 'f1778'],
  ['Kewirausahaan', 'f1779', 'f1780'],
  ['Adaptasi', 'f1781', 'f1782'],
];

const METODE: [string, string][] = [
  ['f21', 'Perkuliahan'],
  ['f22', 'Mendemonstrasikan'],
  ['f23', 'Penelitian/partisipasi dalam proyek riset'],
  ['f24', 'Magang/praktik kerja'],
  ['f25', 'Praktikum'],
  ['f26', 'Kerja lapangan'],
  ['f27', 'Diskusi'],
  ['f28', 'Responsi/tutorial'],
  ['f29', 'Seminar'],
  ['f30', 'Studio'],
  ['f31', 'Perancangan'],
  ['f32', 'Pengembangan (misal produk/karya seni)'],
  ['f33', 'Tugas akhir'],
  ['f34', 'Pelatihan bela negara'],
  ['f35', 'Pertukaran pelajar'],
  ['f36', 'Wirausaha'],
  ['f37', 'Pengabdian kepada masyarakat'],
];

/** Opsi "jawaban bisa lebih dari satu": nilai = kode kolom 0/1 di template resmi. */
export const CARA_MENCARI: Opt[] = [
  ['Melalui iklan di koran/majalah/brosur', 'f401'],
  ['Melamar ke perusahaan tanpa mengetahui lowongan yang ada', 'f402'],
  ['Pergi ke bursa/pameran kerja', 'f403'],
  ['Mencari lewat internet/media sosial/job portal', 'f404'],
  ['Dihubungi oleh perusahaan', 'f405'],
  ['Menghubungi Kementerian Ketenagakerjaan', 'f406'],
  ['Menghubungi agen tenaga kerja komersial/swasta', 'f407'],
  ['Memperoleh informasi karir dari fakultas/universitas', 'f408'],
  ['Menghubungi kantor kemahasiswaan/hubungan alumni', 'f409'],
  ['Melalui jejaring/relasi (misalnya dosen, orang tua, saudara, teman, dll)', 'f411'],
  ['Melalui penempatan kerja atau magang', 'f413'],
  ['Bekerja di tempat yang sama dengan tempat kerja semasa kuliah', 'f414'],
  ['Lainnya', 'f415'],
];

export const ALASAN_TIDAK_RELEVAN: Opt[] = [
  ['Pekerjaan saya saat ini sudah relevan dengan pendidikan saya.', 'f1601'],
  ['Saya belum mendapatkan pekerjaan yang lebih relevan.', 'f1602'],
  ['Di pekerjaan ini saya memperoleh prospek karier yang baik.', 'f1603'],
  ['Saya lebih suka bekerja di area pekerjaan yang tidak ada hubungannya dengan pendidikan saya.', 'f1604'],
  ['Saya dipromosikan ke posisi yang kurang berhubungan dengan pendidikan saya dibanding posisi sebelumnya.', 'f1605'],
  ['Saya dapat memperoleh pendapatan yang lebih tinggi pada pekerjaan saya saat ini.', 'f1606'],
  ['Pekerjaan saya saat ini lebih aman/terjamin.', 'f1607'],
  ['Pekerjaan saya saat ini lebih menarik.', 'f1608'],
  ['Pekerjaan saya saat ini lebih memungkinkan saya mengambil pekerjaan tambahan/jadwal yang fleksibel, dll.', 'f1609'],
  ['Pekerjaan saya saat ini lokasinya lebih dekat dari rumah saya.', 'f1610'],
  ['Pada awal meniti karir ini, saya harus menerima pekerjaan yang tidak berhubungan dengan pendidikan saya.', 'f1612'],
  ['Lainnya', 'f1613'],
];

export const KEMDIKTI_2027: SectionDef[] = [
  {
    title: 'Status saat ini',
    description: 'Kondisi Anda hari ini, bukan saat baru lulus.',
    questions: [
      {
        code: 'f8',
        type: 'single_choice',
        text: 'Apakah status aktivitas Anda saat ini?',
        mapsTo: 'activity_type',
        options: [
          ['Bekerja (penuh waktu/paruh waktu)', '1'],
          ['Wiraswasta/wirausaha/pekerja lepas', '3'],
          ['Melanjutkan pendidikan', '4'],
          ['Tidak bekerja tetapi sedang mencari pekerjaan', '5'],
          ['Belum memungkinkan bekerja (sakit, mengurus keluarga, dan/atau alasan lainnya)', '2'],
        ],
      },
    ],
  },
  {
    title: 'Pekerjaan',
    description: 'Diisi jika Anda bekerja penuh waktu atau paruh waktu.',
    questions: [
      {
        code: 'f502',
        type: 'number',
        text: 'Dalam berapa bulan Anda mendapatkan pekerjaan pertama?',
        help: 'Kelulusan dihitung berdasarkan bulan yudisium. Tulis 0 jika Anda sudah bekerja sebelum lulus.',
        mapsTo: 'waiting_months',
        validation: { min: 0, max: 120 },
        showIf: BEKERJA,
      },
      {
        code: 'f505',
        type: 'number',
        text: 'Berapa rata-rata pendapatan (take home pay dalam rupiah) Anda per bulan?',
        help: 'Take home pay adalah jumlah total penghasilan yang diterima ditambah tunjangan/bonus. Cukup ketik angkanya, contoh 5000000; titik pemisah ribuan muncul otomatis (5.000.000).',
        mapsTo: 'salary_amount',
        validation: { min: 0 },
        showIf: BEKERJA,
      },
      ...lokasi('tempat Anda bekerja', BEKERJA),
      {
        code: 'f1101',
        type: 'single_choice',
        text: 'Apa jenis perusahaan/instansi/institusi tempat Anda bekerja sekarang?',
        options: [
          ['Instansi/lembaga pemerintah', '1'],
          ['Badan Usaha Milik Negara (BUMN)/Badan Usaha Milik Daerah (BUMD)', '6'],
          ['Institusi/organisasi multilateral', '7'],
          ['Institusi/organisasi nirlaba', '2'],
          ['Perusahaan swasta (perusahaan nasional, multinasional, rintisan/startup, UMKM, dan lain-lain)', '3'],
          ['Lainnya', '5'],
        ],
        showIf: BEKERJA,
      },
      { code: 'f1102', type: 'short_text', text: 'Jenis perusahaan/instansi lainnya, tuliskan', showIf: [[{ code: 'f1101', values: ['5'] }]] },
      { code: 'f5b', type: 'short_text', text: 'Apa nama perusahaan/kantor tempat Anda bekerja?', mapsTo: 'organization_name', showIf: BEKERJA },
      { code: 'f5d', type: 'single_choice', text: 'Apa ruang lingkup tempat Anda bekerja?', options: RUANG_LINGKUP, showIf: BEKERJA },
      {
        code: 'f14',
        type: 'single_choice',
        text: 'Seberapa relevan bidang studi dengan pekerjaan Anda saat ini?',
        mapsTo: 'field_relevance',
        options: [['Tidak relevan', '5'], ['Kurang relevan', '4'], ['Cukup relevan', '3'], ['Relevan', '2'], ['Sangat relevan', '1']],
        showIf: BEKERJA,
      },
      {
        code: 'f15',
        type: 'single_choice',
        text: 'Tingkat kesesuaian jenjang pendidikan untuk pekerjaan Anda saat ini?',
        options: [['Tidak perlu pendidikan tinggi', '4'], ['Setingkat lebih rendah', '3'], ['Tingkat yang sama', '2'], ['Setingkat lebih tinggi', '1']],
        showIf: BEKERJA,
      },
      {
        code: 'f301',
        type: 'single_choice',
        text: 'Kapan Anda mulai mencari pekerjaan?',
        help: 'Kelulusan dihitung berdasarkan bulan yudisium; pekerjaan sambilan tidak dimasukkan.',
        options: [
          ['Sebelum lulus', '1'],
          ['Sesudah lulus', '2'],
          ['Saya tidak mencari pekerjaan (misalnya ditawari/ikatan dinas)', '3'],
        ],
        showIf: BEKERJA,
      },
      { code: 'f302', type: 'number', text: 'Perkiraan berapa bulan sebelum lulus?', validation: { min: 0, max: 120 }, showIf: [[{ code: 'f301', values: ['1'] }]] },
      { code: 'f303', type: 'number', text: 'Perkiraan berapa bulan sesudah lulus?', validation: { min: 0, max: 120 }, showIf: [[{ code: 'f301', values: ['2'] }]] },
      {
        code: 'f16',
        type: 'multiple_choice',
        text: 'Jika menurut Anda pekerjaan saat ini tidak relevan dengan latar belakang pendidikan Anda, mengapa Anda mengambilnya? (Jawaban bisa lebih dari satu)',
        options: ALASAN_TIDAK_RELEVAN,
        showIf: BEKERJA,
      },
      { code: 'f1614', type: 'short_text', text: 'Alasan lainnya, tuliskan', showIf: [[{ code: 'f16', values: ['f1613'] }]] },
    ],
  },
  {
    title: 'Wiraswasta',
    description: 'Diisi jika Anda berwiraswasta, berwirausaha, atau bekerja lepas.',
    questions: [
      {
        code: 'f502',
        type: 'number',
        text: 'Dalam berapa bulan setelah lulus Anda memulai wiraswasta/wirausaha?',
        help: 'Tulis dalam angka. Tulis 0 jika usaha sudah berjalan sebelum lulus.',
        mapsTo: 'waiting_months',
        validation: { min: 0, max: 120 },
        showIf: WIRAUSAHA,
      },
      {
        code: 'f505',
        type: 'number',
        text: 'Berapa rata-rata penghasilan Anda per bulan?',
        help: 'Cukup ketik angkanya, contoh 5000000; titik pemisah ribuan muncul otomatis (5.000.000).',
        mapsTo: 'salary_amount',
        validation: { min: 0 },
        showIf: WIRAUSAHA,
      },
      {
        code: 'f5c',
        type: 'single_choice',
        text: 'Jika Anda sedang berwiraswasta/berwirausaha, apa posisi/jabatan Anda saat ini?',
        options: [['Founder', '1'], ['Co-Founder', '2'], ['Freelance/Kerja Lepas', '4']],
        showIf: WIRAUSAHA,
      },
      { code: 'f5b', type: 'short_text', text: 'Apa nama wiraswasta/wirausaha Anda?', mapsTo: 'organization_name', showIf: WIRAUSAHA },
      { code: 'f5e', type: 'single_choice', text: 'Apakah wiraswasta/wirausaha Anda sudah berizin/terdaftar?', options: [['Belum', '0'], ['Sudah', '1']], showIf: WIRAUSAHA },
      { code: 'f5d', type: 'single_choice', text: 'Apa ruang lingkup wiraswasta/wirausaha Anda?', options: RUANG_LINGKUP, showIf: WIRAUSAHA },
      ...lokasi('tempat Anda berwiraswasta/berwirausaha', WIRAUSAHA),
    ],
  },
  {
    title: 'Studi lanjut',
    description: 'Diisi jika Anda melanjutkan pendidikan.',
    questions: [
      { code: 'f18a', type: 'single_choice', text: 'Sumber biaya studi lanjut', options: [['Biaya sendiri', '1'], ['Beasiswa', '2']], showIf: STUDI },
      { code: 'f18b', type: 'short_text', text: 'Perguruan tinggi', mapsTo: 'organization_name', showIf: STUDI },
      { code: 'f18c', type: 'short_text', text: 'Program studi', mapsTo: 'position', showIf: STUDI },
      { code: 'f18d', type: 'date', text: 'Tanggal masuk', mapsTo: 'start_date', showIf: STUDI },
      ...lokasi('tempat Anda melanjutkan studi', STUDI),
    ],
  },
  {
    title: 'Proses mencari pekerjaan',
    description: 'Diisi jika Anda bekerja atau sedang mencari pekerjaan.',
    questions: [
      {
        code: 'f4',
        type: 'multiple_choice',
        text: 'Bagaimana Anda mencari pekerjaan tersebut? (Jawaban bisa lebih dari satu)',
        options: CARA_MENCARI,
        showIf: BEKERJA_ATAU_MENCARI,
      },
      { code: 'f416', type: 'short_text', text: 'Cara lainnya, tuliskan', showIf: [[{ code: 'f4', values: ['f415'] }]] },
      {
        code: 'f6',
        type: 'number',
        text: 'Berapa jumlah perusahaan/instansi/institusi yang sudah Anda lamar (lewat surat atau email) sebelum Anda memperoleh pekerjaan pertama?',
        validation: { min: 0, max: 1000 },
        showIf: BEKERJA_ATAU_MENCARI,
      },
      { code: 'f7', type: 'number', text: 'Berapa jumlah perusahaan/instansi/institusi yang merespons lamaran Anda?', validation: { min: 0, max: 1000 }, showIf: BEKERJA_ATAU_MENCARI },
      { code: 'f7a', type: 'number', text: 'Berapa jumlah perusahaan/instansi/institusi yang mengundang Anda untuk wawancara?', validation: { min: 0, max: 1000 }, showIf: BEKERJA_ATAU_MENCARI },
      {
        code: 'f1001',
        type: 'single_choice',
        text: 'Apakah Anda aktif mencari pekerjaan dalam 4 minggu terakhir?',
        options: [
          ['Tidak', '1'],
          ['Tidak, tapi saya sedang menunggu hasil lamaran kerja', '2'],
          ['Ya, saya akan mulai bekerja dalam 2 minggu ke depan', '3'],
          ['Ya, tapi saya belum pasti akan bekerja dalam 2 minggu ke depan', '4'],
          ['Lainnya', '5'],
        ],
        showIf: BEKERJA_ATAU_MENCARI,
      },
      { code: 'f1002', type: 'short_text', text: 'Jawaban lainnya, tuliskan', showIf: [[{ code: 'f1001', values: ['5'] }]] },
    ],
  },
  {
    title: 'Pembiayaan kuliah',
    questions: [
      {
        code: 'f1201',
        type: 'single_choice',
        text: 'Sebutkan sumber dana dalam pembiayaan kuliah (bukan ketika studi lanjut)',
        options: [
          ['Biaya sendiri/keluarga', '1'],
          ['Beasiswa ADIK', '2'],
          ['Beasiswa KIP-Kuliah (KIP-K)', '3'],
          ['Beasiswa PPA', '4'],
          ['Beasiswa AFIRMASI', '5'],
          ['Beasiswa perusahaan/swasta', '6'],
          ['Beasiswa pemerintah daerah', '8'],
          ['Lainnya', '7'],
        ],
      },
      { code: 'f1202', type: 'short_text', text: 'Sumber dana lainnya, tuliskan', showIf: [[{ code: 'f1201', values: ['7'] }]] },
    ],
  },
  {
    title: 'Kompetensi saat lulus',
    description: 'Pada saat lulus, pada tingkat mana kompetensi di bawah ini yang Anda kuasai?',
    questions: KOMPETENSI.map(([name, code]) => ({ code, type: 'single_choice' as const, text: `Kompetensi yang dikuasai saat lulus: ${name}`, options: LEVEL_KOMPETENSI })),
  },
  {
    title: 'Kompetensi yang diperlukan dalam pekerjaan',
    description: 'Pada saat ini, pada tingkat mana kompetensi di bawah ini yang diperlukan dalam pekerjaan?',
    questions: KOMPETENSI.map(([name, , code]) => ({ code, type: 'single_choice' as const, text: `Kompetensi yang diperlukan dalam pekerjaan: ${name}`, options: LEVEL_KOMPETENSI })),
  },
  {
    title: 'Metode pembelajaran',
    description: 'Menurut Anda seberapa besar penekanan pada bentuk/metode pembelajaran di bawah ini dilaksanakan di program studi tempat Anda kuliah?',
    questions: METODE.map(([code, name]) => ({ code, type: 'single_choice' as const, text: `Penekanan metode pembelajaran: ${name}`, options: PENEKANAN })),
  },
  {
    title: 'Masukan untuk Politeknik TEDC',
    description: 'Pertanyaan tambahan kampus. Tidak dikirim ke Kemdiktisaintek.',
    questions: [{ type: 'long_text', text: 'Apa yang sebaiknya Politeknik TEDC perbaiki dalam pembelajaran atau layanan alumni?', required: false }],
  },
];

/** Kolom identitas sebelum kolom kuesioner. Sesuaikan header dengan "Unduh Template Excel" di laman Kemdiktisaintek. */
export const IDENTITY_COLUMNS: { header: string; label: string; sourceType: 'alumni_field' | 'formula'; sourceKey: string; required: boolean }[] = [
  { header: 'kode_pt', label: 'Kode perguruan tinggi', sourceType: 'formula', sourceKey: 'kode_pt', required: true },
  { header: 'kode_prodi', label: 'Kode program studi', sourceType: 'alumni_field', sourceKey: 'pddikti_code', required: true },
  { header: 'nim', label: 'NIM', sourceType: 'alumni_field', sourceKey: 'nim', required: true },
  { header: 'nama', label: 'Nama lulusan', sourceType: 'alumni_field', sourceKey: 'name', required: true },
  { header: 'tahun_lulus', label: 'Tahun lulus', sourceType: 'alumni_field', sourceKey: 'graduation_year', required: true },
  { header: 'email', label: 'Email', sourceType: 'alumni_field', sourceKey: 'email', required: false },
  { header: 'no_hp', label: 'Nomor HP', sourceType: 'alumni_field', sourceKey: 'phone', required: false },
];

/** Kolom ekspor per kode, urut sesuai panduan. Pilihan ganda dipecah per opsi (0/1). */
export function kemdiktiExportColumns() {
  const seen = new Set<string>();
  const cols: { header: string; sourceKey: string }[] = [];
  for (const section of KEMDIKTI_2027) {
    for (const q of section.questions) {
      if (!q.code || seen.has(q.code)) continue;
      seen.add(q.code);
      if (q.type === 'multiple_choice') {
        for (const [, value] of q.options ?? []) cols.push({ header: value.toUpperCase(), sourceKey: `${q.code}:${value}` });
      } else {
        cols.push({ header: q.code.toUpperCase(), sourceKey: q.code });
      }
    }
  }
  return cols;
}
