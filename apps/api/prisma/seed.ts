/**
 * Seed pengembangan: master data, kuesioner, satu periode aktif, dan akun contoh per peran.
 * Semua nama berawalan "Contoh" agar tidak tertukar dengan data asli. Jangan jalankan di produksi.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { IDENTITY_COLUMNS, KEMDIKTI_2027, kemdiktiExportColumns } from './kemdikti-instrument';
import { loadWilayah } from './wilayah';

const prisma = new PrismaClient();
const day = 86_400_000;
const date = (s: string) => new Date(`${s}T00:00:00Z`);

async function main() {
  const superEmail = process.env.SEED_SUPER_ADMIN_EMAIL;
  const superPassword = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!superEmail || !superPassword || !demoPassword) {
    throw new Error('Isi SEED_SUPER_ADMIN_EMAIL, SEED_SUPER_ADMIN_PASSWORD, SEED_DEMO_PASSWORD di apps/api/.env');
  }
  const demoHash = await argon2.hash(demoPassword);

  // ---- settings (A1). Nilai IKU adalah default skill; cek ulang dengan Kepmen yang berlaku.
  const settings: Record<string, unknown> = {
    'institution.name': 'Tracer Study Politeknik TEDC',
    // Isi kode PT PDDikti resmi lewat menu Pengaturan sebelum ekspor.
    'institution.pddikti_code': '',
    'institution.province': 'Jawa Barat',
    'iku.waiting_months_max': 6,
    'iku.ump_multiplier': 1.2,
    'iku.require_salary_threshold': true,
    'iku.cohort_offset_years': 1,
    'auth.activation_ttl_days': 7,
    'reminder.max_per_24h': 1,
    'talent.invites_per_day': 50,
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value: value as object }, update: {} });
  }

  // ---- template pesan. Placeholder: {{nama}}, {{tautan}}, {{kode}}, {{periode}}, {{batas}}, {{judul}}, {{isi}}, {{pengirim}}, {{aplikasi}}
  const templates: [string, 'email' | 'whatsapp', string | null, string][] = [
    ['activation', 'email', 'Aktivasi akun {{aplikasi}}', `Halo {{nama}},

Akun Anda di {{aplikasi}} sudah dibuat. Buat kata sandi lewat tautan berikut (berlaku 7 hari):
{{tautan}}

Abaikan email ini bila Anda tidak merasa terdaftar.`],
    ['activation', 'whatsapp', null, 'Halo {{nama}}, akun {{aplikasi}} Anda sudah dibuat. Aktifkan lewat tautan ini (berlaku 7 hari): {{tautan}}'],
    ['password_reset', 'email', 'Atur ulang kata sandi {{aplikasi}}', `Halo {{nama}},

Buka tautan berikut dalam 60 menit untuk membuat kata sandi baru:
{{tautan}}

Abaikan email ini bila Anda tidak memintanya.`],
    ['password_reset', 'whatsapp', null, 'Halo {{nama}}, tautan atur ulang kata sandi {{aplikasi}} (berlaku 60 menit): {{tautan}}'],
    ['otp', 'email', 'Kode verifikasi {{aplikasi}}', `Kode verifikasi Anda: {{kode}}
Berlaku 5 menit. Jangan berikan kode ini kepada siapa pun.`],
    ['otp', 'whatsapp', null, 'Kode verifikasi {{aplikasi}}: {{kode}}. Berlaku 5 menit. Jangan berikan kepada siapa pun.'],
    ['tracer_reminder', 'email', 'Pengingat: {{periode}}', `Halo {{nama}},

Kuesioner {{periode}} belum selesai. Batas pengisian {{batas}}. Lanjutkan di:
{{tautan}}

Jawaban tersimpan otomatis, jadi Anda bisa melanjutkan dari bagian terakhir.`],
    ['tracer_reminder', 'whatsapp', null, 'Halo {{nama}}, kuesioner {{periode}} belum selesai. Batas {{batas}}. Lanjutkan di {{tautan}}'],
    ['employer_verify', 'email', 'Verifikasi email perusahaan di {{aplikasi}}', `Halo {{nama}},

Konfirmasi email Anda lewat tautan berikut agar perusahaan bisa diajukan untuk verifikasi:
{{tautan}}

Akun yang tidak diverifikasi dalam 7 hari akan dihapus.`],
    ['notification', 'email', '{{judul}}', `Halo {{nama}},

{{judul}}
{{isi}}

{{tautan}}`],
    ['notification', 'whatsapp', null, '{{judul}}. {{isi}} {{tautan}}'],
    ['chat_unread', 'email', 'Pesan baru dari {{pengirim}}', `Halo {{nama}},

{{pengirim}} mengirim pesan yang belum Anda baca. Buka percakapan di:
{{tautan}}`],
  ];
  for (const [code, channel, subject, body] of templates) {
    await prisma.messageTemplate.upsert({ where: { code_channel: { code, channel } }, create: { code, channel, subject, body }, update: {} });
  }

  // ---- master wilayah Kemdiktisaintek (negara, provinsi, kota/kabupaten)
  await loadWilayah(prisma);

  // ---- jurusan (= program studi; TEDC tidak memakai fakultas)
  const prodi = async (pddiktiCode: string, level: 'D3' | 'D4', name: string) =>
    prisma.studyProgram.upsert({ where: { pddiktiCode }, create: { pddiktiCode, name, level }, update: {} });
  // Daftar jurusan Politeknik TEDC (D3 & D4), sama dengan yang diisi super admin.
  const ti = await prodi('20401', 'D3', 'Teknik Elektronika');
  const si = await prodi('13462', 'D3', 'Rekam Medik Dan Informasi Kesehatan');
  const mn = await prodi('21301', 'D4', 'Mekanik Industri Dan Desain');
  for (const [code, level, name] of [
    ['21312', 'D4', 'Teknik Otomasi'],
    ['21311', 'D4', 'Mekanik Industri Dan Desain/ Mekatronik'],
    ['21403', 'D3', 'Mesin Otomotif'],
    ['22303', 'D4', 'Konstruksi Bangunan'],
    ['24401', 'D3', 'Teknik Kimia'],
    ['55301', 'D4', 'Teknik Informatika'],
    ['56401', 'D3', 'Teknik Komputer'],
    ['57302', 'D4', 'Komputerisasi Akuntansi'],
  ] as const) {
    await prodi(code, level, name);
  }

  // ---- rentang gaji & UMP. Nilai UMP 2025 dari SK gubernur; verifikasi sebelum dipakai untuk laporan.
  const ranges = [
    { label: '< Rp3 juta', minAmount: 0n, maxAmount: 2_999_999n },
    { label: 'Rp3–5 juta', minAmount: 3_000_000n, maxAmount: 5_000_000n },
    { label: 'Rp5–10 juta', minAmount: 5_000_001n, maxAmount: 10_000_000n },
    { label: '> Rp10 juta', minAmount: 10_000_001n, maxAmount: null },
  ];
  if (!(await prisma.salaryRange.count())) {
    await prisma.salaryRange.createMany({ data: ranges.map((r, i) => ({ ...r, sortOrder: i })) });
  }
  const salaryRanges = await prisma.salaryRange.findMany({ orderBy: { sortOrder: 'asc' } });
  for (const w of [
    { province: 'DKI Jakarta', year: 2025, amount: 5_396_761n },
    { province: 'Jawa Barat', year: 2025, amount: 2_191_232n },
    { province: 'Jawa Timur', year: 2025, amount: 2_305_985n },
  ]) {
    await prisma.regionalMinimumWage.upsert({ where: { province_year: { province: w.province, year: w.year } }, create: w, update: {} });
  }

  for (const name of ['TypeScript', 'React', 'SQL', 'Analisis Data', 'Akuntansi', 'Desain UI', 'Komunikasi']) {
    await prisma.skill.upsert({ where: { name }, create: { name }, update: {} });
  }
  const skills = await prisma.skill.findMany();
  const skillId = (name: string) => skills.find((s) => s.name === name)!.id;

  // ---- akun admin
  const superAdmin = await prisma.user.upsert({
    where: { email: superEmail },
    create: { name: 'Super Admin', email: superEmail, password: await argon2.hash(superPassword), role: 'super_admin', status: 'active' },
    update: {},
  });
  const adminUniv = await prisma.user.upsert({
    where: { email: 'admin.tracer@contoh.ac.id' },
    create: { name: 'Contoh Admin Universitas', email: 'admin.tracer@contoh.ac.id', password: demoHash, role: 'admin_tracer', status: 'active' },
    update: {},
  });
  const adminProdi = await prisma.user.upsert({
    where: { email: 'admin.informatika@contoh.ac.id' },
    create: { name: 'Contoh Admin Informatika', email: 'admin.informatika@contoh.ac.id', password: demoHash, role: 'admin_tracer', status: 'active' },
    update: {},
  });
  if (!(await prisma.adminScope.count())) {
    await prisma.adminScope.createMany({
      data: [
        { userId: adminUniv.id, scopeLevel: 'universitas' },
        { userId: adminProdi.id, scopeLevel: 'prodi', studyProgramId: ti.id },
      ],
    });
  }

  // ---- kuesioner: instrumen Kemdiktisaintek 2027 lengkap (lihat kemdikti-instrument.ts)
  const QUESTIONNAIRE_TITLE = 'Tracer Study Kemdiktisaintek 2027 (Lulusan 2026)';
  let questionnaire = await prisma.questionnaire.findFirst({ where: { title: QUESTIONNAIRE_TITLE } });
  if (!questionnaire) {
    questionnaire = await prisma.questionnaire.create({ data: { title: QUESTIONNAIRE_TITLE, type: 'kemdikti', createdById: superAdmin.id } });
    const firstByCode = new Map<string, bigint>();
    const sectionByCode = new Map<number, Map<string, bigint>>();
    const pending: { questionId: bigint; sectionIndex: number; showIf: { code: string; values: string[] }[][] }[] = [];
    for (const [si, sec] of KEMDIKTI_2027.entries()) {
      const section = await prisma.questionnaireSection.create({ data: { questionnaireId: questionnaire.id, title: sec.title, description: sec.description, sortOrder: si } });
      for (const [qi, q] of sec.questions.entries()) {
        const created = await prisma.question.create({
          data: {
            questionnaireId: questionnaire.id,
            sectionId: section.id,
            sortOrder: qi,
            type: q.type,
            text: q.text,
            helpText: q.help,
            code: q.code,
            mapsTo: q.mapsTo,
            isRequired: q.required ?? true,
            validation: q.validation,
            options: q.options ? { create: q.options.map(([label, value], i) => ({ label, value, sortOrder: i })) } : undefined,
          },
        });
        if (q.code && !firstByCode.has(q.code)) firstByCode.set(q.code, created.id);
        if (q.code) sectionByCode.set(si, (sectionByCode.get(si) ?? new Map()).set(q.code, created.id));
        if (q.showIf) pending.push({ questionId: created.id, sectionIndex: si, showIf: q.showIf });
      }
    }
    // Syarat tampil merujuk kode di bagian yang sama bila ada (f5a0 muncul di bagian bekerja/wirausaha/studi), selain itu kemunculan pertama.
    for (const { questionId, sectionIndex, showIf } of pending) {
      for (const [groupNo, group] of showIf.entries()) {
        for (const rule of group) {
          await prisma.questionCondition.create({
            data: { questionId, dependsOnQuestionId: sectionByCode.get(sectionIndex)?.get(rule.code) ?? firstByCode.get(rule.code)!, operator: rule.values.length > 1 ? 'in' : 'equals', value: rule.values.length > 1 ? rule.values : rule.values[0], groupNo },
          });
        }
      }
    }
  }

  // ---- pemetaan ekspor Kemdiktisaintek 2027: identitas + semua kode kuesioner (pilihan ganda dipecah 0/1).
  if (!(await prisma.kemdiktiExportMapping.count({ where: { templateVersion: '2027' } }))) {
    const cols = [
      ...IDENTITY_COLUMNS.map((c) => ({ columnHeader: c.header, sourceType: c.sourceType, sourceKey: c.sourceKey, isRequired: c.required })),
      ...kemdiktiExportColumns().map((c) => ({ columnHeader: c.header, sourceType: 'question_code' as const, sourceKey: c.sourceKey, isRequired: c.sourceKey === 'f8' })),
    ];
    await prisma.kemdiktiExportMapping.updateMany({ data: { isActiveVersion: false } });
    await prisma.kemdiktiExportMapping.createMany({ data: cols.map((c, i) => ({ templateVersion: '2027', columnOrder: i + 1, ...c, isActiveVersion: true })) });
  }

  // ---- periode aktif untuk lulusan 2025
  const now = Date.now();
  let period = await prisma.tracerPeriod.findFirst({ where: { name: 'Tracer Study Lulusan 2025' } });
  if (!period) {
    period = await prisma.tracerPeriod.create({
      data: {
        name: 'Tracer Study Lulusan 2025',
        questionnaireId: questionnaire.id,
        graduationYearFrom: 2025,
        graduationYearTo: 2025,
        startsAt: new Date(now - 10 * day),
        endsAt: new Date(now + 60 * day),
        isMandatory: true,
        status: 'active',
        createdById: superAdmin.id,
      },
    });
    await prisma.questionnaire.update({ where: { id: questionnaire.id }, data: { isLocked: true } });
  }

  // ---- alumni contoh. NIM = username login.
  const alumniSeed = [
    { nim: '2021550001', name: 'Contoh Alumni Belum Mengisi', programId: ti.id, gpa: 3.41, email: 'alumni.a@contoh.ac.id', grad: '2025-08-20' },
    { nim: '2021570002', name: 'Contoh Alumni Sudah Mengisi', programId: si.id, gpa: 3.67, email: 'alumni.b@contoh.ac.id', grad: '2025-08-20' },
    { nim: '2021612003', name: 'Contoh Alumni Tanpa Kontak', programId: mn.id, gpa: 3.12, email: null, grad: '2025-09-15' },
  ];
  for (const a of alumniSeed) {
    const exists = await prisma.alumni.findFirst({ where: { nim: a.nim } });
    if (exists) continue;
    const user = a.email
      ? await prisma.user.create({ data: { name: a.name, username: a.nim, email: a.email, password: demoHash, role: 'alumni', status: 'active' } })
      : null;
    const alumni = await prisma.alumni.create({
      data: {
        userId: user?.id,
        studyProgramId: a.programId,
        nim: a.nim,
        name: a.name,
        email: a.email,
        graduationDate: date(a.grad),
        graduationYear: Number(a.grad.slice(0, 4)),
        gpa: a.gpa,
        contactMissing: !a.email,
      },
    });
    await prisma.tracerResponse.create({ data: { tracerPeriodId: period.id, alumniId: alumni.id } });
  }

  // Alumni B: sudah mengisi, punya karir & profil sehingga job portal terbuka.
  const b = await prisma.alumni.findFirstOrThrow({ where: { nim: '2021570002' } });
  const bResponse = await prisma.tracerResponse.findUniqueOrThrow({
    where: { tracerPeriodId_alumniId: { tracerPeriodId: period.id, alumniId: b.id } },
  });
  if (bResponse.status !== 'selesai') {
    const questions = await prisma.question.findMany({ where: { questionnaireId: questionnaire.id }, include: { options: true, section: true } });
    // Kode ganda (bekerja/wirausaha/studi): ambil versi di bagian "Pekerjaan".
    const byCode = (code: string) => questions.find((x) => x.code === code && (x.section.title === 'Pekerjaan' || !questions.some((y) => y.code === code && y.section.title === 'Pekerjaan')))!;
    const opt = (code: string, ...values: string[]) => byCode(code).options.filter((o) => values.includes(o.value)).map((o) => o.id.toString());
    const range = salaryRanges[2];
    const choice: [string, string[]][] = [
      ['f8', ['1']], ['f1101', ['3']], ['f5d', ['2']], ['f14', ['1']], ['f15', ['2']], ['f301', ['2']], ['f16', ['f1601']],
      ['f4', ['f404', 'f411']], ['f1001', ['1']], ['f1201', ['1']],
      ...['f1761', 'f1763', 'f1765', 'f1767', 'f1769', 'f1771', 'f1773', 'f1775', 'f1777', 'f1779', 'f1781'].map((c) => [c, ['4']] as [string, string[]]),
      ...['f1762', 'f1764', 'f1766', 'f1768', 'f1770', 'f1772', 'f1774', 'f1776', 'f1778', 'f1780', 'f1782'].map((c) => [c, ['4']] as [string, string[]]),
      ...['f21', 'f22', 'f23', 'f24', 'f25', 'f26', 'f27', 'f28', 'f29', 'f30', 'f31', 'f32', 'f33', 'f34', 'f35', 'f36', 'f37'].map((c) => [c, ['3']] as [string, string[]]),
    ];
    const numbers: [string, number][] = [['f502', 2], ['f505', 7_500_000], ['f303', 1], ['f6', 5], ['f7', 3], ['f7a', 2]];
    // Kode master wilayah: ID = Indonesia, 010000 = Prov. D.K.I. Jakarta, 016300 = Kota Jakarta Selatan.
    const texts: [string, string][] = [['f5a0', 'ID'], ['f5a1', '010000'], ['f5a2', '016300'], ['f5b', 'Contoh Konsultan Data']];
    await prisma.tracerAnswer.createMany({
      data: [
        ...choice.map(([code, values]) => ({ tracerResponseId: bResponse.id, questionId: byCode(code).id, valueOptions: opt(code, ...values) })),
        ...numbers.map(([code, valueNumber]) => ({ tracerResponseId: bResponse.id, questionId: byCode(code).id, valueNumber })),
        ...texts.map(([code, valueText]) => ({ tracerResponseId: bResponse.id, questionId: byCode(code).id, valueText })),
      ],
    });
    await prisma.tracerResponse.update({
      where: { id: bResponse.id },
      data: { status: 'selesai', startedAt: new Date(now - 5 * day), submittedAt: new Date(now - 5 * day), lastSavedAt: new Date(now - 5 * day) },
    });
    await prisma.careerEntry.create({
      data: {
        alumniId: b.id,
        activityType: 'bekerja',
        employmentType: 'full_time',
        organizationName: 'Contoh Konsultan Data',
        position: 'Analis Data Junior',
        salaryAmount: 7_500_000n,
        salaryRangeId: range.id,
        fieldRelevance: 'tinggi',
        province: 'DKI Jakarta',
        startDate: date('2025-10-20'),
        isCurrent: true,
        currentMarker: b.id,
        source: 'questionnaire',
        tracerResponseId: bResponse.id,
      },
    });
    // Lulus 2025-08-20, F502 = 2 bulan → mulai 2025-10-20; F505 = Rp7,5 jt ≥ 1,2 × UMP DKI.
    await prisma.alumniIkuSnapshot.upsert({
      where: { alumniId: b.id },
      create: {
        alumniId: b.id,
        currentActivity: 'bekerja',
        firstJobStartDate: date('2025-10-20'),
        waitingMonths: 2,
        fieldRelevance: 'tinggi',
        salaryRangeId: range.id,
        meetsSalaryThreshold: true,
        countsForIku1: true,
        calculatedAt: new Date(),
      },
      update: {},
    });
    await prisma.alumni.update({
      where: { id: b.id },
      data: {
        headline: 'Analis data, fokus SQL dan visualisasi',
        summary: 'Lulusan Sistem Informasi. Terbiasa membersihkan data penjualan dan menyusun dasbor mingguan.',
        province: 'DKI Jakarta',
        openToWork: true,
        talentVisible: true,
        profileCompleteness: 100,
        skills: { create: [{ skillId: skillId('SQL') }, { skillId: skillId('Analisis Data') }] },
      },
    });
  }

  // ---- perusahaan: satu approved dengan loker, satu menunggu verifikasi
  const employer = async (email: string, name: string, company: { name: string; status: 'approved' | 'pending' }) => {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return prisma.companyUser.findUniqueOrThrow({ where: { userId: existing.id }, include: { company: true } });
    const user = await prisma.user.create({ data: { name, email, password: demoHash, role: 'employer', status: 'active' } });
    const created = await prisma.company.create({
      data: {
        name: company.name,
        industry: 'Teknologi Informasi',
        contactName: name,
        contactPosition: 'HR Manager',
        contactEmail: email,
        contactPhone: '6281200000000',
        address: 'Alamat contoh',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        status: company.status,
        verifiedById: company.status === 'approved' ? adminUniv.id : null,
        verifiedAt: company.status === 'approved' ? new Date() : null,
      },
    });
    await prisma.companyUser.create({ data: { companyId: created.id, userId: user.id, role: 'owner' } });
    const someProgram = await prisma.studyProgram.findFirst({ where: { isActive: true, deletedAt: null }, orderBy: { id: 'asc' } });
    if (someProgram) await prisma.companyStudyProgram.create({ data: { companyId: created.id, studyProgramId: someProgram.id } });
    await prisma.companyVerificationLog.create({ data: { companyId: created.id, fromStatus: 'draft', toStatus: 'pending', actorId: user.id } });
    if (company.status === 'approved') {
      await prisma.companyVerificationLog.create({ data: { companyId: created.id, fromStatus: 'pending', toStatus: 'approved', actorId: adminUniv.id } });
    }
    return prisma.companyUser.findUniqueOrThrow({ where: { userId: user.id }, include: { company: true } });
  };

  const mitra = await employer('hr@mitra.contoh.id', 'Contoh HR Mitra', { name: 'PT Contoh Mitra Digital', status: 'approved' });
  await employer('pic@pengaju.contoh.id', 'Contoh PIC Pengaju', { name: 'CV Contoh Pengaju', status: 'pending' });

  if (!(await prisma.jobPosting.count({ where: { companyId: mitra.companyId } }))) {
    const deadline = new Date(new Date(now + 30 * day).toISOString().slice(0, 10));
    const frontend = await prisma.jobPosting.create({
      data: {
        companyId: mitra.companyId,
        createdById: mitra.userId,
        title: 'Frontend Developer (Lulusan Baru)',
        description: 'Membangun antarmuka web untuk produk internal. Bekerja bersama desainer dan backend developer dalam siklus rilis dua mingguan.',
        requirements: 'Paham HTML, CSS, dan JavaScript. Pernah membuat proyek React adalah nilai tambah.',
        employmentType: 'full_time',
        workMode: 'hybrid',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        salaryMin: 6_000_000n,
        salaryMax: 8_000_000n,
        minGpa: 3.0,
        allStudyPrograms: false,
        quota: 2,
        deadline,
        status: 'published',
        publishedAt: new Date(),
        studyPrograms: { create: [{ studyProgramId: ti.id }, { studyProgramId: si.id }] },
        skills: { create: [{ skillId: skillId('React') }, { skillId: skillId('TypeScript') }] },
      },
    });
    await prisma.jobPosting.create({
      data: {
        companyId: mitra.companyId,
        createdById: mitra.userId,
        title: 'Staf Analis Bisnis',
        description: 'Menyusun laporan kinerja penjualan bulanan dan membantu tim produk membaca data pelanggan.',
        employmentType: 'kontrak',
        workMode: 'onsite',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        showSalary: false,
        salaryMin: 5_500_000n,
        salaryMax: 7_000_000n,
        allStudyPrograms: true,
        deadline,
        status: 'published',
        publishedAt: new Date(),
        skills: { create: [{ skillId: skillId('Analisis Data') }, { skillId: skillId('SQL') }] },
      },
    });
    const bUser = await prisma.user.findUniqueOrThrow({ where: { username: '2021570002' } });
    await prisma.jobApplication.create({
      data: {
        jobPostingId: frontend.id,
        alumniId: b.id,
        status: 'applied',
        meetsRequirements: true,
        statusChangedAt: new Date(),
        coverLetter: 'Saya tertarik dengan posisi ini karena ingin beralih dari analisis data ke pengembangan antarmuka.',
        histories: { create: { toStatus: 'applied', changedById: bUser.id } },
      },
    });
  }

  console.log('Seed selesai.');
  console.log(`Super admin  : ${superEmail}`);
  console.log('Admin univ   : admin.tracer@contoh.ac.id');
  console.log('Admin prodi  : admin.informatika@contoh.ac.id (scope Informatika)');
  console.log('Alumni       : 2021550001 (belum mengisi), 2021570002 (sudah mengisi)');
  console.log('Employer     : hr@mitra.contoh.id (approved), pic@pengaju.contoh.id (pending)');
  console.log('Kata sandi akun contoh = SEED_DEMO_PASSWORD di .env');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
