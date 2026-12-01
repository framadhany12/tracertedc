import { existsSync, readFileSync } from 'fs';
import JSZip from 'jszip';
import { resolve } from 'path';
import type { Distribution, ReportStats } from './report-stats';

/**
 * Laporan Akhir Tracer Study dalam format Word, berbasis template kampus
 * "Template LAPORAN TRACER STUDY-New.docx" (dokumen TRACER-01) yang disimpan di assets/.
 *
 * Yang dipakai apa adanya dari template: kop/tabel dokumen di sampul, gaya, footer & nomor halaman, ukuran
 * halaman tiap bagian (termasuk lampiran lanskap). Isi Daftar Isi, BAB I–III, dan lampiran dibuat ulang
 * dari data; titik-titik isian di sampul (tahun akademik, tanggal, halaman) diisi otomatis.
 */

export interface ReportMeta {
  institution: string;
  academicYear: string; // "2025/2026"
  scopeLabel: string; // "Program Studi D4 Teknik Informatika" / "Seluruh Program Studi"
  graduationYears: string; // "2025" atau "2024–2025"
  periodName: string;
  startsAt: Date;
  endsAt: Date;
  link: string;
  generatedAt: Date;
}

export interface AppendixRow {
  nim: string;
  name: string;
  program: string;
  graduationYear: number;
  status: string;
  organization: string;
  waitingMonths: number | null;
  location: string;
}

const TEMPLATE_CANDIDATES = [
  resolve(process.cwd(), 'assets/template-laporan-tracer.docx'),
  resolve(__dirname, '../../../assets/template-laporan-tracer.docx'),
  resolve(process.cwd(), 'apps/api/assets/template-laporan-tracer.docx'),
];

export function templatePath() {
  const found = TEMPLATE_CANDIDATES.find((p) => existsSync(p));
  if (!found) throw new Error('Template laporan (assets/template-laporan-tracer.docx) tidak ditemukan.');
  return found;
}

// ---------------------------------------------------------------- XML helpers (gaya mengikuti template: Cambria 11, spasi 1,5)

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = '<w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:cs="Calibri"/>';
const rPr = (opts: { bold?: boolean; size?: number } = {}) => `<w:rPr>${FONT}${opts.bold ? '<w:b/>' : ''}<w:sz w:val="${opts.size ?? 22}"/><w:szCs w:val="${opts.size ?? 22}"/></w:rPr>`;
const run = (text: string, opts: { bold?: boolean; size?: number } = {}) => `<w:r>${rPr(opts)}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;

type Align = 'left' | 'center' | 'both' | 'right';
interface ParaOpts {
  align?: Align;
  bold?: boolean;
  style?: string;
  indent?: { left?: number; hanging?: number; firstLine?: number };
  spacingAfter?: number;
  keepNext?: boolean;
  pageBreakBefore?: boolean;
}

function para(content: string | string[], o: ParaOpts = {}) {
  const runs = (Array.isArray(content) ? content : [content]).map((c) => (c.startsWith('<w:') ? c : run(c, { bold: o.bold }))).join('');
  const ind = o.indent
    ? `<w:ind${o.indent.left !== undefined ? ` w:left="${o.indent.left}"` : ''}${o.indent.hanging !== undefined ? ` w:hanging="${o.indent.hanging}"` : ''}${o.indent.firstLine !== undefined ? ` w:firstLine="${o.indent.firstLine}"` : ''}/>`
    : '';
  return `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.keepNext ? '<w:keepNext/>' : ''}${o.pageBreakBefore ? '<w:pageBreakBefore/>' : ''}<w:spacing w:after="${o.spacingAfter ?? 120}" w:line="360" w:lineRule="auto"/>${ind}<w:jc w:val="${o.align ?? 'both'}"/>${rPr({ bold: o.bold })}</w:pPr>${runs}</w:p>`;
}

const body = (text: string) => para(text, { indent: { firstLine: 567 } });
const caption = (text: string) => para(text, { align: 'center', keepNext: true, spacingAfter: 60 });
const subTitle = (text: string) => para(text, { bold: true, keepNext: true });

let bookmarkId = 100;
/** Judul BAB (level 1) dan subbab (level 2) memakai gaya Heading1/Heading2 template supaya masuk Daftar Isi. */
function heading(level: 1 | 2, lines: string[], pageBreakBefore = false) {
  const id = bookmarkId++;
  const runs = lines.map((l, i) => `<w:r>${rPr({ bold: true, size: 22 })}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(l)}</w:t></w:r>`).join('');
  return `<w:p><w:pPr><w:pStyle w:val="Heading${level}"/><w:keepNext/>${pageBreakBefore ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="240" w:after="120" w:line="360" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/><w:jc w:val="${level === 1 ? 'center' : 'left'}"/>${rPr({ bold: true })}</w:pPr><w:bookmarkStart w:id="${id}" w:name="_TocLap${id}"/>${runs}<w:bookmarkEnd w:id="${id}"/></w:p>`;
}

/** Daftar bernomor manual ("1." / "a.") dengan indent gantung; tidak bergantung pada numbering.xml template. */
function list(items: string[], marker: (i: number) => string = (i) => `${i + 1}.`, left = 567) {
  return items.map((t, i) => para([run(`${marker(i)}\t`), run(t)], { indent: { left, hanging: 425 } })).join('');
}

interface Col {
  title: string;
  width: number;
  align?: Align;
}

function table(cols: Col[], rows: (string | number)[][], opts: { totalRow?: (string | number)[]; size?: number } = {}) {
  const width = cols.reduce((s, c) => s + c.width, 0);
  const size = opts.size ?? 22;
  const cell = (text: string | number, col: Col, bold = false, header = false) =>
    `<w:tc><w:tcPr><w:tcW w:w="${col.width}" w:type="dxa"/>${header ? '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>' : ''}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/><w:jc w:val="${header ? 'center' : (col.align ?? 'left')}"/></w:pPr><w:r>${rPr({ bold, size })}<w:t xml:space="preserve">${esc(String(text))}</w:t></w:r></w:p></w:tc>`;
  const tr = (cells: string, header = false) => `<w:tr><w:trPr>${header ? '<w:tblHeader/>' : ''}<w:cantSplit/><w:jc w:val="center"/></w:trPr>${cells}</w:tr>`;
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
    `<w:tblGrid>${cols.map((c) => `<w:gridCol w:w="${c.width}"/>`).join('')}</w:tblGrid>` +
    tr(cols.map((c) => cell(c.title, c, true, true)).join(''), true) +
    rows.map((r) => tr(r.map((v, i) => cell(v, cols[i])).join(''))).join('') +
    (opts.totalRow ? tr(opts.totalRow.map((v, i) => cell(v, cols[i], true)).join('')) : '') +
    `</w:tbl>` +
    para('', { spacingAfter: 0 })
  );
}

const fmtPct = (n: number | null) => (n === null ? '–' : `${n.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
const fmtDate = (d: Date) => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

/** Tabel distribusi standar template: label | jumlah | (persentase) + baris Grand Total. */
function distTable(head: string, dist: Distribution, withPercent = true) {
  const cols: Col[] = withPercent
    ? [{ title: head, width: 4400 }, { title: 'Jumlah', width: 1300, align: 'center' }, { title: 'Persentase', width: 1500, align: 'center' }]
    : [{ title: head, width: 5000 }, { title: 'Jumlah', width: 1500, align: 'center' }];
  const rows = dist.rows.map((r) => (withPercent ? [r.label, r.count, fmtPct(r.percent)] : [r.label, r.count]));
  return table(cols, rows, { totalRow: withPercent ? ['Grand Total', dist.total, dist.total ? '100%' : '–'] : ['Grand Total', dist.total] });
}

const noData = (what: string) => body(`Belum ada data ${what} pada periode ini.`);

// ---------------------------------------------------------------- isi laporan

let tableNo = 0;
const nextTable = (title: string) => caption(`Tabel ${++tableNo}. ${title}`);

function chapterOne(m: ReportMeta, s: ReportStats) {
  const inst = m.institution;
  return [
    heading(1, ['BAB I', 'PENDAHULUAN'], true),
    heading(2, ['1.1 LATAR BELAKANG']),
    body(
      'Keterserapan lulusan Perguruan Tinggi dalam dunia kerja tentu menjadi tolok ukur keberhasilan Perguruan Tinggi dalam mendidik mahasiswa-mahasiswa untuk membentuk karakter dan keterampilan yang dapat memberikan sumbangsih kepada bangsa. Dengan demikian kampus tentu memiliki tanggung jawab untuk memfasilitasi serta menjembatani lulusan-lulusan perguruan tinggi untuk memasuki dunia kerja.',
    ),
    body(
      `Untuk dapat mengukur sejauh mana Perguruan Tinggi berhasil membentuk lulusan-lulusan yang dapat berguna bagi masyarakat perlu diadakan Tracer Study yang ditujukan kepada stakeholder yakni lulusan atau alumni dan perusahaan pengguna lulusan/alumni Perguruan Tinggi setiap tahunnya. Hal yang akan dibahas dalam Tracer Study meliputi pembelajaran selama lulusan mengabdikan ilmunya, apakah ilmu yang dimiliki bermanfaat dan sesuai dengan kebutuhan masyarakat, dan apakah diperlukan ilmu-ilmu di luar materi dari perguruan tinggi untuk menunjang performa wisudawan dalam menjalani pekerjaannya. Selain hal-hal tersebut, dengan adanya Tracer Study ${inst} juga dapat mengetahui waktu tunggu, jenis perusahaan, status pekerjaan, jabatan serta pendapatan.`,
    ),
    body(
      `Hasil dari Tracer Study ini akan memberikan manfaat secara langsung bagi ${inst} karena selain menjadi monitoring, Tracer Study dapat berfungsi sebagai feedback bagi institusi untuk mengevaluasi dan memperbaiki kurikulum dan pengelolaan Perguruan Tinggi, agar lulusan dapat mengakomodasi kebutuhan/tuntutan masyarakat dan Perguruan Tinggi. Selain itu, hasil Tracer Study yang dilakukan juga sangat bermanfaat bagi ${inst} sebagai penunjang dalam akreditasi program studi maupun institusi.`,
    ),
    heading(2, ['1.2 TUJUAN']),
    body(`Tujuan diadakannya Tracer Study ${inst} sebagai berikut:`),
    list(
      [
        `Mengetahui outcome pendidikan yang dihasilkan oleh ${inst}.`,
        `Mengetahui kontribusi ${inst} terhadap kompetensi yang ada di dunia kerja.`,
        `Monitoring kemampuan adaptasi lulusan ${inst} ketika memasuki dunia kerja.`,
        `Sebagai bahan evaluasi bagi ${inst} untuk meningkatkan kualitas di masa yang akan datang.`,
      ],
      (i) => `${String.fromCharCode(97 + i)}.`,
    ),
    heading(2, ['1.3 TARGET POPULASI DAN METODE PENGUMPULAN']),
    body(`Dalam Tracer Study ini populasi yang dituju adalah seluruh alumni ${m.scopeLabel === 'Seluruh Program Studi' ? inst : `${m.scopeLabel} ${inst}`} yang lulus pada tahun ${m.graduationYears} yaitu ${s.population.toLocaleString('id-ID')} alumni.`),
    body(`Metode pengumpulan data yang digunakan dalam riset ini adalah metode survei online dengan kuesioner pada Sistem Tracer Study ${inst} melalui tautan ${m.link}.`),
    body(
      'Pertanyaan dalam kuesioner yang disebarkan terdiri dari pertanyaan terbuka dan tertutup mengikuti instrumen Tracer Study Kemdiktisaintek. Kuesioner ini disebarkan baik melalui email, pesan elektronik (WhatsApp), notifikasi aplikasi, dan melalui media sosial.',
    ),
    body(
      'Selain melalui email, pesan elektronik dan media sosial, penyampaian informasi kegiatan ini dilakukan melalui grup-grup komunikasi di masing-masing jurusan melalui ketua jurusan maupun sekretaris jurusan. Metode ini dirasakan cukup efektif untuk mendorong para alumni berpartisipasi dalam kegiatan tracer study karena para dosen/ketua jurusan memiliki kedekatan emosional yang sangat baik dengan para mahasiswa/alumni.',
    ),
    heading(2, ['1.4 WAKTU PELAKSANAAN']),
    body(`Pelaksanaan kegiatan tracer study periode "${m.periodName}" dimulai ${fmtDate(m.startsAt)} sampai dengan ${fmtDate(m.endsAt)}, yang diinformasikan kepada alumni melalui email dan notifikasi pada Sistem Tracer Study.`),
  ].join('');
}

function chapterTwo(m: ReportMeta, s: ReportStats) {
  const inst = m.institution;
  const out: string[] = [heading(1, ['BAB II', 'HASIL DAN ANALISIS'], true), heading(2, ['2.1 RESPONDEN'])];
  out.push(
    body(
      `Tracer study tahun akademik ${m.academicYear} untuk lulusan tahun ${m.graduationYears} ini menjangkau ${s.respondents.toLocaleString('id-ID')} alumni dari ${s.population.toLocaleString('id-ID')} alumni yang menjadi target (tingkat respons ${fmtPct(s.responseRate)}). Adapun rincian responden tracer study ini dapat dilihat pada tabel berikut ini:`,
    ),
  );
  out.push(nextTable('Responden berdasarkan Jenis Kelamin'), distTable('Jenis Kelamin', s.gender, false));
  out.push(para(`Dilihat dari Program Studi, maka responden tracer study ${inst} antara lain:`, { keepNext: true }));
  out.push(nextTable('Responden berdasarkan Program Studi'), distTable('Program Studi', s.programs, false));

  out.push(heading(2, ['2.2 PEKERJAAN']));
  out.push(para(`Dari ${s.respondents.toLocaleString('id-ID')} responden survei, didapat hasil berdasarkan status pekerjaan sebagai berikut:`, { keepNext: true }));
  out.push(...(s.status.total ? [nextTable('Responden Status Pekerjaan Alumni'), distTable('Status Alumni', s.status)] : [noData('status pekerjaan')]));

  out.push(subTitle('Masa Tunggu Alumni'));
  out.push(
    body(
      `Tracer Study ${inst} juga memberikan informasi terkait waktu yang dibutuhkan oleh para lulusan untuk mendapatkan pekerjaan pertamanya atau memulai usaha. Diperoleh hasil sebanyak ${s.waiting.total.toLocaleString('id-ID')} responden yang telah mendapatkan pekerjaan pertama kali atau berwirausaha yang disajikan pada tabel di bawah ini.`,
    ),
  );
  out.push(...(s.waiting.total ? [nextTable('Masa Tunggu Alumni'), distTable('Masa Tunggu Alumni', s.waiting)] : [noData('masa tunggu')]));

  out.push(subTitle('Jenis Tempat Kerja'));
  out.push(body('Hasil responden berdasarkan jenis perusahaan/instansi tempat bekerja dengan sebaran pada tabel berikut ini.'));
  out.push(...(s.companyType.total ? [nextTable('Responden berdasarkan Jenis Perusahaan'), distTable('Jenis Perusahaan', s.companyType)] : [noData('jenis perusahaan')]));

  out.push(subTitle('Kategori Perusahaan'));
  out.push(body('Hasil responden berdasarkan kategori (ruang lingkup) perusahaan tempat bekerja atau berwirausaha tertera pada tabel berikut ini.'));
  out.push(...(s.companyScope.total ? [nextTable('Responden berdasarkan Kategori Perusahaan'), distTable('Kategori Perusahaan', s.companyScope)] : [noData('kategori perusahaan')]));

  out.push(subTitle('Keselarasan Horizontal'));
  out.push(
    body(
      s.horizontal.alignedPercent === null
        ? 'Keselarasan horizontal yaitu relevansi antara bidang pekerjaan alumni dengan bidang ilmu/prodi lulusan yang bersangkutan. Belum ada data pada periode ini.'
        : `Keselarasan horizontal yaitu relevansi antara bidang pekerjaan alumni dengan bidang ilmu/prodi lulusan yang bersangkutan. Alumni ${inst} yang bekerja pada bidang yang cukup relevan sampai sangat relevan dengan latar belakang studinya sebesar ${fmtPct(s.horizontal.alignedPercent)} (${s.horizontal.category}).`,
    ),
  );
  if (s.horizontal.dist.total) out.push(nextTable('Keselarasan Horizontal'), distTable('Relevansi Bidang Studi', s.horizontal.dist));

  out.push(subTitle('Keselarasan Vertikal'));
  out.push(
    body(
      s.vertical.alignedPercent === null
        ? 'Keselarasan vertikal yaitu relevansi antara jenjang pendidikan alumni dengan pekerjaan yang bersangkutan. Belum ada data pada periode ini.'
        : `Keselarasan vertikal yaitu relevansi antara jenjang pendidikan alumni dengan pekerjaan yang bersangkutan. Alumni ${inst} yang bekerja pada tingkat pendidikan yang sama atau lebih tinggi sebesar ${fmtPct(s.vertical.alignedPercent)} (${s.vertical.category}).`,
    ),
  );
  if (s.vertical.dist.total) out.push(nextTable('Keselarasan Vertikal'), distTable('Kesesuaian Jenjang Pendidikan', s.vertical.dist));

  out.push(subTitle('Informasi Lowongan Pekerjaan'));
  const top = s.jobInfo.rows.filter((r) => r.count > 0).slice(0, 3);
  out.push(
    body(
      top.length
        ? `Hasil responden berdasarkan cara mendapatkan informasi lowongan pekerjaan sebagian besar didapat ${top.map((r) => r.label.toLowerCase()).join('; ')}. Satu responden dapat memilih lebih dari satu cara, sehingga persentase dihitung terhadap ${s.jobInfo.total.toLocaleString('id-ID')} responden yang menjawab.`
        : 'Belum ada data cara mendapatkan informasi lowongan pekerjaan pada periode ini.',
    ),
  );
  if (top.length) {
    out.push(nextTable('Cara Mendapatkan Informasi Lowongan Pekerjaan'));
    out.push(
      table(
        [{ title: 'Cara Mencari Pekerjaan', width: 5200 }, { title: 'Jumlah', width: 1200, align: 'center' }, { title: 'Persentase', width: 1400, align: 'center' }],
        s.jobInfo.rows.map((r) => [r.label, r.count, fmtPct(r.percent)]),
      ),
    );
  }

  out.push(subTitle('Kompetensi'));
  out.push(
    body(
      `Kemampuan alumni ${inst} tidak hanya dinilai dari hard skill saja namun juga dinilai dari soft skill. Kedua kemampuan tersebut selayaknya terus diasah selama masa studi di perguruan tinggi. Dalam survei ini alumni diminta memberikan umpan balik atau penilaian terhadap penguasaan kompetensi yang ia miliki saat lulus. Responden memberikan penilaian sebagai berikut:`,
    ),
  );
  if (s.competencies.length) {
    out.push(nextTable('Kompetensi Lulusan'));
    const w = 620;
    out.push(
      table(
        [
          // Lebar total = lebar teks halaman tegak (7.937 dxa).
          { title: 'Kompetensi', width: 1737 },
          ...['ST', '%', 'T', '%', 'C', '%', 'R', '%', 'SR', '%'].map((t): Col => ({ title: t, width: w, align: 'center' })),
        ],
        s.competencies.map((c) => [c.name, ...c.counts.flatMap((n) => [n, (c.total ? Math.round((n / c.total) * 1000) / 10 : 0).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })])]),
        { size: 18 },
      ),
      para('Keterangan: ST = Sangat Tinggi, T = Tinggi, C = Cukup, R = Rendah, SR = Sangat Rendah.', { align: 'left' }),
    );
  } else out.push(noData('kompetensi'));

  out.push(subTitle('Kepuasan Alumni Terhadap Layanan Kemahasiswaan dan Alumni'));
  if (s.satisfaction.length) {
    out.push(body('Kepuasan alumni diukur berdasarkan layanan yang dirasakan oleh alumni, berikut rekapitulasi kepuasan alumni terhadap layanan kemahasiswaan dan alumni.'));
    for (const q of s.satisfaction) out.push(nextTable(q.question), distTable('Penilaian', q.dist));
  } else {
    out.push(body('Kuesioner periode ini belum memuat bagian kepuasan layanan kemahasiswaan dan alumni. Tambahkan bagian berjudul "Kepuasan ..." pada kuesioner agar rekapitulasinya muncul di bagian ini.'));
  }
  return out.join('');
}

function chapterThree(m: ReportMeta, s: ReportStats) {
  const inst = m.institution;
  const within6 = s.waiting.rows.slice(1, 3).reduce((a, r) => a + r.count, 0);
  const over6 = s.waiting.rows.slice(3).reduce((a, r) => a + r.count, 0);
  const before = s.waiting.rows[0]?.count ?? 0;
  const conclusions = [
    `Alumni yang telah bekerja sebanyak ${s.working} orang, yang berwirausaha ${s.entrepreneur} orang, yang melanjutkan pendidikan tinggi ${s.studying} orang, dan yang sedang mencari pekerjaan ${s.seeking} orang.`,
    s.waiting.total
      ? `Masa tunggu alumni yang telah bekerja/berwirausaha diperoleh hasil sebanyak ${before} responden mendapatkan pekerjaan pertama kali sebelum lulus, ${within6} responden kurang dari atau sama dengan 6 bulan setelah lulus, dan ${over6} responden lebih dari 6 bulan setelah lulus.`
      : 'Belum ada data masa tunggu alumni pada periode ini.',
  ];
  if (s.horizontal.alignedPercent !== null) conclusions.push(`Keselarasan horizontal (relevansi bidang studi dengan pekerjaan) sebesar ${fmtPct(s.horizontal.alignedPercent)} (${s.horizontal.category}).`);
  if (s.vertical.alignedPercent !== null) conclusions.push(`Keselarasan vertikal (kesesuaian jenjang pendidikan dengan pekerjaan) sebesar ${fmtPct(s.vertical.alignedPercent)} (${s.vertical.category}).`);

  const out: string[] = [heading(1, ['BAB III', 'KESIMPULAN DAN SARAN'], true), heading(2, ['3.1 KESIMPULAN'])];
  out.push(body(`Tracer study ini menjangkau ${s.respondents.toLocaleString('id-ID')} responden yang berasal dari lulusan tahun ${m.graduationYears} ${inst} (${m.scopeLabel}), dapat disimpulkan bahwa:`));
  out.push(list(conclusions));
  if (s.competencies.length) {
    out.push(para([run(`${conclusions.length + 1}.\t`), run(`Kompetensi lulusan dari ${s.respondents.toLocaleString('id-ID')} responden berdasarkan isian ${s.competencies.length} indikator:`)], { indent: { left: 567, hanging: 425 } }));
    out.push(
      list(
        s.competencies.map(
          (c) => `${c.name} dengan jumlah responden yang mengisi Sangat Tinggi–Tinggi sebanyak ${c.counts[0] + c.counts[1]} dengan persentase (ST-T terhadap C-R-SR) sebesar ${fmtPct(c.highPercent)} (${c.category}).`,
        ),
        (i) => `${String.fromCharCode(97 + i)}.`,
        992,
      ),
    );
  }
  const n = conclusions.length + (s.competencies.length ? 2 : 1);
  out.push(
    para(
      [
        run(`${n}.\t`),
        run(
          s.responseRate >= 70
            ? `Tingkat partisipasi alumni sudah baik: dari total ${s.population.toLocaleString('id-ID')} lulusan, ${s.respondents.toLocaleString('id-ID')} responden mengisi formulir penelusuran alumni atau sebesar ${fmtPct(s.responseRate)}.`
            : `Penelusuran alumni ini masih kurang memperoleh data responden sebagai sampel. Dari total ${s.population.toLocaleString('id-ID')} lulusan hanya ${s.respondents.toLocaleString('id-ID')} responden yang mengisi formulir penelusuran alumni atau sebesar ${fmtPct(s.responseRate)}.`,
        ),
      ],
      { indent: { left: 567, hanging: 425 } },
    ),
  );

  out.push(heading(2, ['3.2 SARAN']));
  const lowest = [...s.competencies].sort((a, b) => a.highPercent - b.highPercent)[0];
  const suggestions = [
    'Pembimbingan mahasiswa agar menjadi manusia yang berkualitas serta beretika, melalui kelas pelatihan bekerja sebagai bekal agar mahasiswa dapat menjadi pribadi yang lebih kritis, bijaksana, dan memiliki jiwa kepemimpinan.',
    'Lebih banyak membuat kegiatan atau program pengembangan kemahasiswaan seperti keilmuan, bakat, minat, dan kemampuan, agar menanamkan sikap yang merangsang daya kreasi dan inovasi, pemahaman profesi, serta meningkatkan kemampuan meneliti dan menulis karya ilmiah.',
  ];
  if (lowest && lowest.highPercent < 80) suggestions.push(`Pengembangan program untuk kompetensi ${lowest.name.toLowerCase()} yang capaiannya paling rendah (${fmtPct(lowest.highPercent)}, ${lowest.category}).`);
  if (s.horizontal.alignedPercent !== null && s.horizontal.alignedPercent < 80) suggestions.push('Memperkuat kerja sama dengan industri yang relevan dengan bidang program studi agar keselarasan horizontal lulusan meningkat.');
  if (s.responseRate < 70) suggestions.push('Bekerja sama dengan Dosen Wali Program Studi untuk meningkatkan jumlah responden yang mengisi formulir penelusuran alumni.');
  out.push(list(suggestions));
  return out.join('');
}

function appendix(m: ReportMeta, rows: AppendixRow[]) {
  const cols: Col[] = [
    { title: 'No', width: 500, align: 'center' },
    { title: 'NIM', width: 1100 },
    { title: 'Nama', width: 2000 },
    { title: 'Program Studi', width: 1700 },
    { title: 'Lulus', width: 650, align: 'center' },
    { title: 'Status', width: 1500 },
    { title: 'Tempat Kerja/Usaha/Studi', width: 1900 },
    { title: 'Masa Tunggu (bln)', width: 900, align: 'center' },
    { title: 'Lokasi (kode wilayah)', width: 2400 },
  ];
  return [
    para('LAMPIRAN', { bold: true, align: 'center', pageBreakBefore: true }),
    para(`Hasil ekspor responden tracer study ${m.scopeLabel} — periode ${m.periodName}`, { align: 'center' }),
    rows.length
      ? table(
          cols,
          rows.map((r, i) => [i + 1, r.nim, r.name, r.program, r.graduationYear, r.status, r.organization || '–', r.waitingMonths ?? '–', r.location || '–']),
          { size: 16 },
        )
      : body('Belum ada responden yang menyelesaikan kuesioner pada periode ini.'),
  ].join('');
}

/** Daftar Isi sebagai field TOC; Word memperbarui nomor halaman saat dokumen dibuka (updateFields). */
function tableOfContents() {
  return [
    `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:spacing w:after="240"/><w:jc w:val="center"/></w:pPr><w:r>${rPr({ bold: true })}<w:t>DAFTAR ISI</w:t></w:r></w:p>`,
    `<w:p><w:pPr><w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="7927"/></w:tabs></w:pPr><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r>${rPr()}<w:t>Klik kanan di sini lalu pilih "Update Field" bila daftar isi belum muncul.</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`,
  ].join('');
}

// ---------------------------------------------------------------- perakitan

export async function buildFinalReportDocx(template: Buffer, meta: ReportMeta, stats: ReportStats, rows: AppendixRow[]): Promise<Buffer> {
  bookmarkId = 100;
  tableNo = 0;
  const zip = await JSZip.loadAsync(template);
  const xml = await zip.file('word/document.xml')!.async('string');

  const bodyStart = xml.indexOf('<w:body>') + '<w:body>'.length;
  const sectRe = /<w:sectPr[\s\S]*?<\/w:sectPr>/g;
  const sects = [...xml.matchAll(sectRe)].map((m) => ({ xml: m[0], index: m.index! }));
  if (sects.length < 4) throw new Error('Struktur template laporan tidak dikenali (butuh 4 bagian halaman).');
  // Bagian 1 = sampul (diambil utuh sampai paragraf pemisah bagiannya).
  let coverEnd = xml.indexOf('</w:p>', sects[0].index) + '</w:p>'.length;
  // Sampul template dibungkus content control "Cover Pages" (<w:sdt>) yang ditutup setelah pemisah bagian.
  const count = (s: string, tag: string) => s.split(tag).length - 1;
  while (count(xml.slice(bodyStart, coverEnd), '<w:sdt>') > count(xml.slice(bodyStart, coverEnd), '</w:sdt>')) {
    const close = xml.indexOf('</w:sdt>', coverEnd);
    if (close < 0) throw new Error('Struktur sampul template laporan tidak dikenali.');
    coverEnd = close + '</w:sdt>'.length;
  }
  let cover = xml.slice(bodyStart, coverEnd);

  const fill = (placeholder: string, value: string) => {
    if (!cover.includes(placeholder)) return;
    cover = cover.replace(placeholder, value);
  };
  const year = esc(meta.academicYear);
  fill('<w:t>………</w:t>', `<w:t>${year}</w:t>`);
  // Judul sampul: tahun akademik + cakupan prodi di bawahnya.
  const big = cover.indexOf('<w:t>…….</w:t>');
  if (big >= 0) {
    cover = cover.replace('<w:t>…….</w:t>', `<w:t>${year}</w:t>`);
    const end = cover.indexOf('</w:p>', big) + '</w:p>'.length;
    const scope = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr>${FONT}<w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${esc(meta.scopeLabel.toUpperCase())}</w:t></w:r></w:p>`;
    // Pakai baris kosong template di bawah judul (bila ada) agar sampul tetap satu halaman.
    const rest = cover.slice(end);
    const blankEnd = rest.startsWith('<w:p') ? rest.indexOf('</w:p>') + '</w:p>'.length : 0;
    const next = blankEnd && !rest.slice(0, blankEnd).includes('<w:r>') && !rest.slice(0, blankEnd).includes('<w:r ') ? [rest.slice(0, blankEnd)] : null;
    cover = cover.slice(0, end) + scope + cover.slice(end + (next ? next[0].length : 0));
  }
  fill('<w:t>………………..</w:t>', `<w:t>${esc(fmtDate(meta.generatedAt))}</w:t>`);
  fill('<w:t>……….</w:t></w:r>', `<w:t xml:space="preserve"></w:t></w:r><w:fldSimple w:instr=" NUMPAGES "><w:r>${rPr()}<w:t>1</w:t></w:r></w:fldSimple>`);

  const sectionBreak = (sect: string) => `<w:p><w:pPr>${sect}</w:pPr></w:p>`;
  const content =
    cover +
    tableOfContents() +
    sectionBreak(sects[1].xml) +
    chapterOne(meta, stats) +
    chapterTwo(meta, stats) +
    chapterThree(meta, stats) +
    sectionBreak(sects[2].xml) +
    appendix(meta, rows) +
    sects[sects.length - 1].xml;

  const head = xml.slice(0, bodyStart);
  zip.file('word/document.xml', `${head}${content}</w:body></w:document>`);

  // Minta Word memperbarui field (Daftar Isi, jumlah halaman) saat dibuka.
  const settings = await zip.file('word/settings.xml')!.async('string');
  if (!settings.includes('w:updateFields')) zip.file('word/settings.xml', settings.replace(/(<w:settings[^>]*>)/, '$1<w:updateFields w:val="true"/>'));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export const readTemplate = () => readFileSync(templatePath());
