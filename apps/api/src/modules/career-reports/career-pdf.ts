import { existsSync } from 'fs';
import { resolve } from 'path';
import PDFDocument from 'pdfkit';

/** Warna mengikuti tema aplikasi (oranye) supaya dokumen terasa satu keluarga dengan dasbor. */
const C = {
  brand: '#EA580C',
  brandStrong: '#C2410C',
  brandSoft: '#FFF1E8',
  ink: '#0C1622',
  steel: '#5A6472',
  hairline: '#E4E7EB',
  panel: '#F7F8FA',
  link: '#0A6FA3',
  success: '#15803D',
  warn: '#B45309',
};

const PAGE = { margin: 48, width: 595.28, height: 841.89 }; // A4
const CONTENT_W = PAGE.width - PAGE.margin * 2;
const FOOTER_SPACE = 40;

export interface PdfAchievement {
  category: 'sertifikasi' | 'pelatihan' | 'seminar' | 'organisasi';
  name: string;
  issuer: string | null;
  role: string | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  credentialUrl: string | null;
}

export interface PdfCareer {
  activityType: 'bekerja' | 'wiraswasta' | 'studi_lanjut' | 'mencari_kerja';
  employmentType: 'full_time' | 'part_time' | 'kontrak' | 'magang' | 'freelance' | null;
  organizationName: string | null;
  position: string | null;
  organizationLevel: 'lokal' | 'nasional' | 'multinasional' | null;
  fieldRelevance: 'tinggi' | 'sedang' | 'rendah' | null;
  province: string | null;
  startDate: Date;
  endDate: Date | null;
  isCurrent: boolean;
}

export interface PdfAlumni {
  name: string;
  nim: string;
  programLabel: string; // "D3 Teknik Mesin"
  departmentName: string | null;
  graduationYear: number;
  gpa: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  province: string | null;
  headline: string | null;
  summary: string | null;
  activityLabel: string;
  activityKey: string;
  currentJob: string | null; // "Teknisi · PT X"
  waitingMonths: number | null;
  tracerStatus: string | null;
  skills: string[];
  cvUrl: string | null; // tautan ke aplikasi (perlu login admin)
  /** Seluruh riwayat karier, terbaru dulu. */
  careers: PdfCareer[];
  achievements: PdfAchievement[];
}

export interface PdfMeta {
  campusName: string;
  /** Judul cakupan di kop, mis. "Jurusan Teknik Mesin" atau "Semua program studi". */
  scopeTitle: string;
  generatedBy: string;
  generatedAt: Date;
}

const fmtDate = (d: Date | null) => (d ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d) : '');
const fmtShort = (d: Date | null) => (d ? new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(d) : '');

function logoPath() {
  const candidates = [resolve(process.cwd(), 'assets/logo-tedc.png'), resolve(__dirname, '../../../assets/logo-tedc.png'), resolve(process.cwd(), 'apps/api/assets/logo-tedc.png')];
  return candidates.find((p) => existsSync(p)) ?? null;
}

type Doc = PDFKit.PDFDocument;

/** Kop dokumen: logo, nama kampus, cakupan prodi/jurusan, dan garis aksen. */
function header(doc: Doc, meta: PdfMeta, title: string, subtitle: string) {
  // Mengikuti ukuran halaman aktif supaya kop yang sama dipakai di halaman potret maupun lanskap.
  const pageW = doc.page.width;
  const cw = pageW - PAGE.margin * 2;
  const top = PAGE.margin - 8;
  doc.rect(0, 0, pageW, 6).fill(C.brand);
  const logo = logoPath();
  if (logo) doc.image(logo, PAGE.margin, top, { width: 44, height: 44 });
  const x = PAGE.margin + (logo ? 56 : 0);
  doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(15).text(meta.campusName, x, top + 2, { width: cw - 220 });
  doc.fillColor(C.steel).font('Helvetica').fontSize(9.5).text(meta.scopeTitle, x, top + 22, { width: cw - 220 });
  doc.fillColor(C.brandStrong).font('Helvetica-Bold').fontSize(11).text(title, PAGE.margin, top + 4, { width: cw, align: 'right' });
  doc.fillColor(C.steel).font('Helvetica').fontSize(8.5).text(subtitle, PAGE.margin, top + 20, { width: cw, align: 'right' });
  const lineY = top + 56;
  doc.moveTo(PAGE.margin, lineY).lineTo(pageW - PAGE.margin, lineY).lineWidth(1.2).strokeColor(C.brand).stroke();
  doc.y = lineY + 16;
  doc.x = PAGE.margin;
}

function ensureSpace(doc: Doc, needed: number, onNewPage: () => void) {
  if (doc.y + needed > PAGE.height - PAGE.margin - FOOTER_SPACE) {
    doc.addPage();
    onNewPage();
  }
}

function sectionTitle(doc: Doc, text: string, onNewPage: () => void) {
  ensureSpace(doc, 40, onNewPage);
  const y = doc.y + 4;
  doc.rect(PAGE.margin, y, 3, 14).fill(C.brand);
  doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(11.5).text(text, PAGE.margin + 10, y + 1);
  doc.y = y + 22;
  doc.x = PAGE.margin;
}

/** Tabel dua kolom label–nilai untuk data diri. */
function keyValues(doc: Doc, rows: [string, string][], onNewPage: () => void) {
  const colW = CONTENT_W / 2;
  const items = rows.filter(([, v]) => v);
  for (let i = 0; i < items.length; i += 2) {
    ensureSpace(doc, 34, onNewPage);
    const y = doc.y;
    let maxH = 0;
    for (let j = 0; j < 2 && i + j < items.length; j++) {
      const [k, v] = items[i + j]!;
      const x = PAGE.margin + j * colW;
      doc.fillColor(C.steel).font('Helvetica').fontSize(8).text(k.toUpperCase(), x, y, { width: colW - 12, characterSpacing: 0.4 });
      doc.fillColor(C.ink).font('Helvetica').fontSize(10).text(v, x, y + 11, { width: colW - 12 });
      maxH = Math.max(maxH, doc.y - y);
    }
    doc.y = y + maxH + 8;
  }
  doc.x = PAGE.margin;
}

function badge(doc: Doc, text: string, x: number, y: number, color: string, bg: string) {
  doc.font('Helvetica-Bold').fontSize(8.5);
  const w = doc.widthOfString(text) + 14;
  doc.roundedRect(x, y, w, 16, 8).fill(bg);
  doc.fillColor(color).text(text, x + 7, y + 4, { lineBreak: false });
  return w;
}

const CATEGORY_TITLE: Record<PdfAchievement['category'], string> = {
  sertifikasi: 'Sertifikasi',
  pelatihan: 'Pelatihan',
  seminar: 'Seminar',
  organisasi: 'Pengalaman organisasi',
};

function achievementInfo(a: PdfAchievement) {
  switch (a.category) {
    case 'sertifikasi':
      return [a.issuer, a.issuedAt && `Terbit ${fmtShort(a.issuedAt)}`, a.expiresAt && `berlaku s.d. ${fmtShort(a.expiresAt)}`];
    case 'organisasi':
      return [a.role, a.issuedAt && `${fmtShort(a.issuedAt)} – ${a.expiresAt ? fmtShort(a.expiresAt) : 'sekarang'}`];
    case 'seminar':
      return [a.issuer, a.issuedAt && fmtShort(a.issuedAt)];
    default:
      // Mulai & selesai di bulan yang sama cukup ditulis sekali.
      return [a.issuer, a.issuedAt && (a.expiresAt && fmtShort(a.expiresAt) !== fmtShort(a.issuedAt) ? `${fmtShort(a.issuedAt)} – ${fmtShort(a.expiresAt)}` : fmtShort(a.issuedAt))];
  }
}

/** Daftar pencapaian satu kategori: nama tebal, keterangan abu, dan tautan bukti yang bisa diklik. */
function achievementList(doc: Doc, items: PdfAchievement[], onNewPage: () => void) {
  if (!items.length) {
    doc.fillColor(C.steel).font('Helvetica-Oblique').fontSize(9.5).text('Belum diisi.', PAGE.margin, doc.y);
    doc.y += 6;
    return;
  }
  for (const a of items) {
    ensureSpace(doc, 44, onNewPage);
    const y = doc.y;
    doc.circle(PAGE.margin + 4, y + 5.5, 2.2).fill(C.brand);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10).text(a.name, PAGE.margin + 14, y, { width: CONTENT_W - 14 });
    const info = achievementInfo(a).filter(Boolean).join('  ·  ');
    if (info) doc.fillColor(C.steel).font('Helvetica').fontSize(9).text(info, PAGE.margin + 14, doc.y + 1, { width: CONTENT_W - 14 });
    if (a.credentialUrl) {
      doc.fillColor(C.link).font('Helvetica').fontSize(8.5).text(a.credentialUrl, PAGE.margin + 14, doc.y + 1, {
        width: CONTENT_W - 14,
        link: a.credentialUrl,
        underline: true,
      });
    }
    doc.y += 7;
  }
  doc.x = PAGE.margin;
}

const CAREER_ACTIVITY: Record<PdfCareer['activityType'], string> = {
  bekerja: 'Bekerja',
  wiraswasta: 'Wiraswasta',
  studi_lanjut: 'Studi lanjut',
  mencari_kerja: 'Mencari kerja',
};
const EMPLOYMENT: Record<NonNullable<PdfCareer['employmentType']>, string> = {
  full_time: 'Penuh waktu',
  part_time: 'Paruh waktu',
  kontrak: 'Kontrak',
  magang: 'Magang',
  freelance: 'Freelance',
};
const ORG_LEVEL: Record<NonNullable<PdfCareer['organizationLevel']>, string> = { lokal: 'Lokal', nasional: 'Nasional', multinasional: 'Multinasional' };
const RELEVANCE: Record<NonNullable<PdfCareer['fieldRelevance']>, string> = { tinggi: 'tinggi', sedang: 'sedang', rendah: 'rendah' };

/** Riwayat karier: jabatan & instansi tebal, lalu jenis, periode, tingkat, dan kesesuaian bidang. */
function careerList(doc: Doc, items: PdfCareer[], onNewPage: () => void) {
  if (!items.length) {
    doc.fillColor(C.steel).font('Helvetica-Oblique').fontSize(9.5).text('Belum ada riwayat karier.', PAGE.margin, doc.y);
    doc.y += 6;
    return;
  }
  for (const c of items) {
    ensureSpace(doc, 44, onNewPage);
    const y = doc.y;
    doc.circle(PAGE.margin + 4, y + 5.5, 2.2).fill(c.isCurrent ? C.success : C.brand);
    const title = [c.position, c.organizationName].filter(Boolean).join(' — ') || CAREER_ACTIVITY[c.activityType];
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10).text(c.isCurrent ? `${title}  (saat ini)` : title, PAGE.margin + 14, y, { width: CONTENT_W - 14 });
    const end = c.isCurrent ? 'sekarang' : c.endDate ? fmtShort(c.endDate) : '';
    const info = [
      CAREER_ACTIVITY[c.activityType],
      c.employmentType && EMPLOYMENT[c.employmentType],
      `${fmtShort(c.startDate)}${end ? ` – ${end}` : ''}`,
      c.organizationLevel && `Instansi ${ORG_LEVEL[c.organizationLevel]}`,
      c.province,
      c.fieldRelevance && `Kesesuaian bidang ${RELEVANCE[c.fieldRelevance]}`,
    ]
      .filter(Boolean)
      .join('  ·  ');
    doc.fillColor(C.steel).font('Helvetica').fontSize(9).text(info, PAGE.margin + 14, doc.y + 1, { width: CONTENT_W - 14 });
    doc.y += 7;
  }
  doc.x = PAGE.margin;
}

function alumniProfile(doc: Doc, a: PdfAlumni, meta: PdfMeta) {
  const reheader = () => header(doc, meta, 'Profil Alumni', `${a.name} · ${a.nim}`);
  header(doc, meta, 'Profil Alumni', `Dicetak ${fmtDate(meta.generatedAt)}`);

  // Kartu identitas: nama besar, prodi, status kegiatan.
  const cardY = doc.y;
  doc.roundedRect(PAGE.margin, cardY, CONTENT_W, 74, 8).fill(C.brandSoft);
  doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(17).text(a.name, PAGE.margin + 16, cardY + 12, { width: CONTENT_W - 32 });
  doc.fillColor(C.steel).font('Helvetica').fontSize(10).text(
    [`NIM ${a.nim}`, a.programLabel, a.departmentName && `Jurusan ${a.departmentName}`, `Lulus ${a.graduationYear}`].filter(Boolean).join('  ·  '),
    PAGE.margin + 16,
    cardY + 34,
    { width: CONTENT_W - 32 },
  );
  const working = a.activityKey === 'bekerja' || a.activityKey === 'wiraswasta';
  let bx = PAGE.margin + 16;
  bx += badge(doc, a.activityLabel, bx, cardY + 50, working ? C.success : C.warn, '#FFFFFF') + 6;
  if (a.tracerStatus) badge(doc, `Tracer: ${a.tracerStatus}`, bx, cardY + 50, C.steel, '#FFFFFF');
  doc.y = cardY + 88;
  doc.x = PAGE.margin;

  if (a.headline || a.summary) {
    if (a.headline) doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(10.5).text(a.headline, PAGE.margin, doc.y, { width: CONTENT_W });
    if (a.summary) doc.fillColor(C.ink).font('Helvetica').fontSize(9.5).text(a.summary, PAGE.margin, doc.y + 2, { width: CONTENT_W, lineGap: 1.5 });
    doc.y += 10;
  }

  sectionTitle(doc, 'Data diri', reheader);
  keyValues(
    doc,
    [
      ['Email', a.email ?? ''],
      ['No. HP', a.phone ?? ''],
      ['Domisili', [a.city, a.province].filter(Boolean).join(', ')],
      ['IPK', a.gpa ?? ''],
      ['Status kegiatan', a.activityLabel],
      ['Pekerjaan / usaha saat ini', a.currentJob ?? ''],
      ['Masa tunggu kerja pertama', a.waitingMonths !== null ? `${a.waitingMonths} bulan` : ''],
      ['Keahlian', a.skills.join(', ')],
    ],
    reheader,
  );

  sectionTitle(doc, 'Riwayat karier', reheader);
  careerList(doc, a.careers, reheader);

  sectionTitle(doc, 'Curriculum vitae', reheader);
  if (a.cvUrl) {
    doc.fillColor(C.ink).font('Helvetica').fontSize(9.5).text('CV utama tersimpan di sistem. Buka (perlu masuk sebagai admin):', PAGE.margin, doc.y);
    doc.fillColor(C.link).fontSize(9).text(a.cvUrl, PAGE.margin, doc.y + 2, { link: a.cvUrl, underline: true, width: CONTENT_W });
  } else {
    doc.fillColor(C.steel).font('Helvetica-Oblique').fontSize(9.5).text('Alumni belum mengunggah CV.', PAGE.margin, doc.y);
  }
  doc.y += 8;

  for (const cat of ['sertifikasi', 'pelatihan', 'seminar', 'organisasi'] as const) {
    sectionTitle(doc, CATEGORY_TITLE[cat], reheader);
    achievementList(doc, a.achievements.filter((x) => x.category === cat), reheader);
  }
}

/** Halaman ringkasan untuk ekspor banyak alumni: tabel nama, prodi, dan status. */
function summaryPage(doc: Doc, list: PdfAlumni[], meta: PdfMeta) {
  const reheader = () => header(doc, meta, 'Rekap Alumni', `${list.length} alumni`);
  header(doc, meta, 'Rekap Alumni', `${list.length} alumni · dicetak ${fmtDate(meta.generatedAt)}`);
  const cols = [
    { title: 'NIM', w: 78 },
    { title: 'Nama', w: 150 },
    { title: 'Program studi', w: 120 },
    { title: 'Lulus', w: 40 },
    { title: 'Status', w: CONTENT_W - 78 - 150 - 120 - 40 },
  ];
  const head = () => {
    const y = doc.y;
    doc.rect(PAGE.margin, y, CONTENT_W, 20).fill(C.brand);
    let x = PAGE.margin + 6;
    for (const c of cols) {
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text(c.title, x, y + 6, { width: c.w - 8, lineBreak: false });
      x += c.w;
    }
    doc.y = y + 22;
  };
  head();
  list.forEach((a, i) => {
    if (doc.y + 22 > PAGE.height - PAGE.margin - FOOTER_SPACE) {
      doc.addPage();
      reheader();
      head();
    }
    const y = doc.y;
    if (i % 2) doc.rect(PAGE.margin, y - 2, CONTENT_W, 20).fill(C.panel);
    const cells = [a.nim, a.name, a.programLabel, String(a.graduationYear), [a.activityLabel, a.currentJob].filter(Boolean).join(' · ')];
    let x = PAGE.margin + 6;
    cells.forEach((v, j) => {
      doc.fillColor(C.ink).font(j === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).text(v, x, y + 3, { width: cols[j]!.w - 8, height: 12, ellipsis: true, lineBreak: false });
      x += cols[j]!.w;
    });
    doc.y = y + 20;
  });
}

/** Nomor halaman + catatan kerahasiaan di setiap halaman (setelah semua konten jadi). */
function footers(doc: Doc, meta: PdfMeta) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const pageW = doc.page.width;
    const cw = pageW - PAGE.margin * 2;
    const y = doc.page.height - PAGE.margin + 6;
    doc.moveTo(PAGE.margin, y - 6).lineTo(pageW - PAGE.margin, y - 6).lineWidth(0.5).strokeColor(C.hairline).stroke();
    doc.fillColor(C.steel).font('Helvetica').fontSize(7.5);
    doc.text(`Data pribadi alumni — gunakan sesuai UU PDP No. 27/2022. Dicetak oleh ${meta.generatedBy}.`, PAGE.margin, y, { width: cw - 80, lineBreak: false });
    doc.text(`Halaman ${i - range.start + 1} dari ${range.count}`, PAGE.margin, y, { width: cw, align: 'right', lineBreak: false });
  }
}

export interface PdfTableColumn {
  title: string;
  /** Bobot lebar relatif terhadap kolom lain. */
  weight: number;
  bold?: boolean;
}

/**
 * Tabel lanskap berkop kampus, dikelompokkan per judul (mis. per lowongan / per seminar).
 * Dipakai untuk ekspor pelamar lowongan dan peserta seminar.
 */
export function buildTablePdf(
  opts: { title: string; subtitle: string; columns: PdfTableColumn[]; groups: { heading: string; note?: string; rows: string[][] }[]; emptyText: string },
  meta: PdfMeta,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: PAGE.margin, bottom: 20, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: { Title: `${opts.title} — ${meta.scopeTitle}`, Author: meta.campusName, Creator: 'Tracer Study' },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => {
    doc.on('end', () => res(Buffer.concat(chunks)));
    doc.on('error', rej);
  });

  const cw = doc.page.width - PAGE.margin * 2;
  const bottom = () => doc.page.height - PAGE.margin - FOOTER_SPACE;
  const totalWeight = opts.columns.reduce((t, c) => t + c.weight, 0);
  const widths = opts.columns.map((c) => (c.weight / totalWeight) * cw);
  const reheader = () => header(doc, meta, opts.title, opts.subtitle);
  const tableHead = () => {
    const y = doc.y;
    doc.rect(PAGE.margin, y, cw, 20).fill(C.brand);
    let x = PAGE.margin + 6;
    opts.columns.forEach((c, j) => {
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text(c.title, x, y + 6, { width: widths[j]! - 8, height: 11, lineBreak: false, ellipsis: true });
      x += widths[j]!;
    });
    doc.y = y + 22;
  };

  reheader();
  if (!opts.groups.some((g) => g.rows.length)) {
    doc.fillColor(C.steel).font('Helvetica-Oblique').fontSize(10).text(opts.emptyText, PAGE.margin, doc.y);
  }
  for (const g of opts.groups) {
    if (!g.rows.length) continue;
    if (doc.y + 70 > bottom()) {
      doc.addPage();
      reheader();
    }
    const y = doc.y + 4;
    doc.rect(PAGE.margin, y, 3, 14).fill(C.brand);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(11).text(g.heading, PAGE.margin + 10, y + 1, { width: cw - 10 });
    if (g.note) doc.fillColor(C.steel).font('Helvetica').fontSize(8.5).text(g.note, PAGE.margin + 10, doc.y + 1, { width: cw - 10 });
    doc.y += 8;
    tableHead();
    g.rows.forEach((cells, i) => {
      if (doc.y + 20 > bottom()) {
        doc.addPage();
        reheader();
        tableHead();
      }
      const ry = doc.y;
      if (i % 2) doc.rect(PAGE.margin, ry - 2, cw, 19).fill(C.panel);
      let x = PAGE.margin + 6;
      cells.forEach((v, j) => {
        doc.fillColor(C.ink).font(opts.columns[j]?.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).text(v || '—', x, ry + 3, { width: widths[j]! - 8, height: 11, lineBreak: false, ellipsis: true });
        x += widths[j]!;
      });
      doc.y = ry + 19;
    });
    doc.y += 10;
  }
  footers(doc, meta);
  doc.end();
  return done;
}

/** Satu alumni → profil lengkap. Banyak alumni → halaman rekap disusul profil masing-masing. */
export function buildAlumniPdf(list: PdfAlumni[], meta: PdfMeta): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.margin, bottom: 20, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: { Title: list.length === 1 ? `Profil Alumni ${list[0]!.name}` : `Rekap Alumni ${meta.scopeTitle}`, Author: meta.campusName, Creator: 'Tracer Study' },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => {
    doc.on('end', () => res(Buffer.concat(chunks)));
    doc.on('error', rej);
  });

  if (list.length > 1) summaryPage(doc, list, meta);
  list.forEach((a, i) => {
    if (list.length > 1 || i > 0) doc.addPage();
    alumniProfile(doc, a, meta);
  });
  footers(doc, meta);
  doc.end();
  return done;
}
