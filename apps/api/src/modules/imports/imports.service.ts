import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
import { Readable } from 'stream';
import { AppException, notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { QueueService } from '../../infra/queue.service';
import { RealtimeService } from '../../infra/realtime';
import { StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CleanRow, DEFAULT_ALUMNI_PASSWORD, IMPORT_COLUMNS, isRowError, OPTIONAL_COLUMNS, RawRow, RowError, validateRow } from './import-rows';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';

/**
 * Baris pratinjau yang disimpan di DB. Sandi khusus dari file TIDAK disimpan sebagai teks:
 * di-hash saat validasi (passwordHash) dan tidak pernah dikirim ke UI.
 */
type PreviewRow = Omit<CleanRow, 'password'> & { action: 'new' | 'update'; passwordHash: string | null };
interface Preview {
  rows: PreviewRow[];
  errors: RowError[];
}

/** Ringkasan akun yang dibuat/diaktifkan saat impor, disimpan di previewPayload.accounts. */
interface AccountSummary {
  created: number;
  activated: number;
  kept: number;
  customPassword: number;
}

const XLSX_MIME = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'];
const CSV_MIME = ['text/csv', 'application/vnd.ms-excel', 'text/plain'];
const CHUNK = 500;

@Injectable()
export class ImportsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.queue.register('imports', async (name, data: { batchId: string; userId: string }) => {
      if (name === 'validate') await this.validate(BigInt(data.batchId), BigInt(data.userId));
      if (name === 'commit') await this.commit(BigInt(data.batchId), BigInt(data.userId));
    });
  }

  async template() {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('alumni');
    sheet.addRow([...IMPORT_COLUMNS, ...OPTIONAL_COLUMNS]);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((c) => (c.width = 18));
    const notes = wb.addWorksheet('petunjuk');
    [
      ['Kolom', 'Aturan'],
      ['nim', 'Wajib. Unik per prodi. Impor ulang NIM yang sama memperbarui data, tidak membuat akun ganda.'],
      ['nama', 'Wajib.'],
      ['email', 'Opsional, format email.'],
      ['no_hp', 'Opsional. 08xx atau 62xx; disimpan sebagai 62xxxxxxxxxx.'],
      ['kode_prodi', 'Wajib. Kode prodi PDDikti yang terdaftar di sistem dan dalam cakupan Anda.'],
      ['tahun_masuk', 'Opsional, 4 digit.'],
      ['tanggal_lulus', 'Wajib. YYYY-MM-DD atau DD/MM/YYYY, tidak di masa depan.'],
      ['ipk', 'Opsional, 0–4. Koma atau titik.'],
      ['jenis_kelamin', 'Opsional, L atau P.'],
      [
        'password',
        `Opsional. Sandi awal akun alumni (min. 8 karakter, huruf & angka). Kosongkan untuk sandi bawaan "${DEFAULT_ALUMNI_PASSWORD}". Alumni wajib mengganti sandi saat login pertama. Akun yang sudah aktif tidak diubah sandinya.`,
      ],
      ['', ''],
      ['Login alumni', 'Username = NIM (atau email). Akun langsung aktif setelah impor dikonfirmasi.'],
    ].forEach((r) => notes.addRow(r));
    notes.getColumn(1).width = 16;
    notes.getColumn(2).width = 90;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  private async allowedCodes(admin: AuthUser) {
    const scope = await scopedStudyProgramIds(this.prisma, admin);
    const programs = await this.prisma.studyProgram.findMany({
      where: { isActive: true, deletedAt: null, ...(scope ? { id: { in: scope } } : {}) },
      select: { id: true, pddiktiCode: true },
    });
    return new Map(programs.map((p) => [p.pddiktiCode, p.id]));
  }

  async upload(admin: AuthUser, file: Express.Multer.File | undefined, meta: RequestMeta) {
    if (!file) throw new AppException('VALIDATION_FAILED', 'Pilih file Excel atau CSV.', HttpStatus.UNPROCESSABLE_ENTITY);
    const lower = file.originalname.toLowerCase();
    const ok = (lower.endsWith('.xlsx') && XLSX_MIME.includes(file.mimetype)) || (lower.endsWith('.csv') && CSV_MIME.includes(file.mimetype));
    if (!ok) throw new AppException('VALIDATION_FAILED', 'File harus .xlsx atau .csv.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (file.size > 20 * 1024 * 1024) throw new AppException('VALIDATION_FAILED', 'Ukuran file maksimal 20 MB.', HttpStatus.UNPROCESSABLE_ENTITY);

    const filePath = await this.storage.save('imports', file.originalname, file.buffer);
    const batch = await this.prisma.importBatch.create({ data: { uploadedById: admin.id, source: 'file', filePath, status: 'validating' } });
    await this.audit.log({ userId: admin.id, action: 'alumni.import.upload', subjectType: 'import_batch', subjectId: batch.id, newValues: { file: file.originalname }, meta });
    await this.queue.add('imports', 'validate', { batchId: batch.id.toString(), userId: admin.id.toString() });
    return batch;
  }

  private async readRows(path: string): Promise<{ header: string[]; rows: { no: number; raw: RawRow }[] }> {
    const wb = new ExcelJS.Workbook();
    const buffer = await this.storage.read(path);
    const sheet = path.endsWith('.csv') ? await wb.csv.read(Readable.from(buffer)) : (await wb.xlsx.load(buffer as unknown as ArrayBuffer), wb.worksheets[0]);
    if (!sheet) return { header: [], rows: [] };
    const header = ((sheet.getRow(1).values as unknown[]) ?? []).slice(1).map((v) => String(v ?? '').trim().toLowerCase());
    const rows: { no: number; raw: RawRow }[] = [];
    sheet.eachRow((row, no) => {
      if (no === 1) return;
      const values = (row.values as unknown[]).slice(1);
      if (values.every((v) => v === null || v === undefined || String(v).trim() === '')) return;
      const raw: RawRow = {};
      header.forEach((h, i) => ((raw as Record<string, unknown>)[h] = values[i]));
      rows.push({ no, raw });
    });
    return { header, rows };
  }

  async validate(batchId: bigint, userId: bigint, presetRows?: { no: number; raw: RawRow }[]) {
    const batch = await this.prisma.importBatch.findUniqueOrThrow({ where: { id: batchId } });
    const admin = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const codes = await this.allowedCodes({ id: admin.id, role: admin.role, name: admin.name });

    let rows = presetRows;
    if (!rows) {
      const parsed = await this.readRows(batch.filePath!);
      const missing = IMPORT_COLUMNS.filter((c) => !parsed.header.includes(c));
      if (missing.length) {
        await this.prisma.importBatch.update({
          where: { id: batchId },
          data: { status: 'failed', previewPayload: { rows: [], errors: [{ row: 1, nim: '', messages: [`Kolom tidak ditemukan: ${missing.join(', ')}. Pakai template terbaru.`] }] } },
        });
        this.realtime.toUser(userId, 'import:progress', { batchId: batchId.toString(), status: 'failed' });
        return;
      }
      rows = parsed.rows;
    }

    const preview: Preview = { rows: [], errors: [] };
    const seen = new Set<string>();
    for (const { no, raw } of rows) {
      const result = validateRow(raw, no, new Set(codes.keys()));
      if (isRowError(result)) {
        preview.errors.push(result);
        continue;
      }
      const key = `${result.nim}|${result.pddiktiCode}`;
      if (seen.has(key)) {
        preview.errors.push({ row: no, nim: result.nim, messages: ['NIM ganda di dalam file'] });
        continue;
      }
      seen.add(key);
      const exists = await this.prisma.alumni.findFirst({ where: { nim: result.nim, studyProgramId: codes.get(result.pddiktiCode)! }, select: { id: true } });
      const { password, ...clean } = result;
      preview.rows.push({ ...clean, action: exists ? 'update' : 'new', passwordHash: password ? await argon2.hash(password) : null });
    }

    await this.prisma.importBatch.update({
      where: { id: batchId },
      data: {
        status: 'preview',
        totalRows: rows.length,
        newRows: preview.rows.filter((r) => r.action === 'new').length,
        updatedRows: preview.rows.filter((r) => r.action === 'update').length,
        failedRows: preview.errors.length,
        previewPayload: preview as unknown as Prisma.InputJsonValue,
      },
    });
    this.realtime.toUser(userId, 'import:progress', { batchId: batchId.toString(), status: 'preview' });
  }

  private async ownBatch(admin: AuthUser, id: bigint) {
    const batch = await this.prisma.importBatch.findUnique({ where: { id } });
    if (!batch || (admin.role !== 'super_admin' && batch.uploadedById !== admin.id)) throw notFound('Batch impor');
    return batch;
  }

  list(admin: AuthUser) {
    return this.prisma.importBatch.findMany({
      where: admin.role === 'super_admin' ? {} : { uploadedById: admin.id },
      select: { id: true, source: true, status: true, totalRows: true, newRows: true, updatedRows: true, failedRows: true, createdAt: true, completedAt: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  async detail(admin: AuthUser, id: bigint) {
    const { previewPayload, ...batch } = await this.ownBatch(admin, id);
    const p = (previewPayload ?? { rows: [], errors: [] }) as unknown as Preview & { accounts?: AccountSummary };
    return {
      ...batch,
      sample: p.rows.slice(0, 20).map(({ passwordHash, ...r }) => ({ ...r, customPassword: !!passwordHash })),
      customPasswordRows: p.rows.filter((r) => r.passwordHash).length,
      defaultPassword: DEFAULT_ALUMNI_PASSWORD,
      accounts: p.accounts ?? null,
      errors: p.errors.slice(0, 100),
    };
  }

  async confirm(admin: AuthUser, id: bigint, meta: RequestMeta) {
    const batch = await this.ownBatch(admin, id);
    if (batch.status !== 'preview') throw new AppException('INVALID_STATUS_TRANSITION', 'Batch ini tidak sedang menunggu konfirmasi.', HttpStatus.CONFLICT);
    if (!batch.newRows && !batch.updatedRows) throw new AppException('VALIDATION_FAILED', 'Tidak ada baris valid untuk diimpor.', HttpStatus.UNPROCESSABLE_ENTITY);
    await this.prisma.importBatch.update({ where: { id }, data: { status: 'importing' } });
    await this.audit.log({ userId: admin.id, action: 'alumni.import.confirm', subjectType: 'import_batch', subjectId: id, meta });
    await this.queue.add('imports', 'commit', { batchId: id.toString(), userId: admin.id.toString() });
    return { status: 'importing' };
  }

  async cancel(admin: AuthUser, id: bigint) {
    const batch = await this.ownBatch(admin, id);
    if (batch.status !== 'preview' && batch.status !== 'failed') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Batch ini tidak bisa dibatalkan.', HttpStatus.CONFLICT);
    }
    await this.prisma.importBatch.update({ where: { id }, data: { status: 'cancelled' } });
    return { status: 'cancelled' };
  }

  /**
   * Upsert per 500 baris dalam transaksi, sekaligus menyiapkan akun login alumni:
   * - alumni tanpa akun / akun belum aktif: akun aktif dengan sandi awal (kolom password atau sandi bawaan),
   *   username = NIM, wajib ganti sandi saat login pertama;
   * - akun yang sudah aktif: sandinya tidak diubah.
   */
  async commit(batchId: bigint, userId: bigint) {
    const batch = await this.prisma.importBatch.findUniqueOrThrow({ where: { id: batchId } });
    if (batch.status !== 'importing') return;
    const preview = batch.previewPayload as unknown as Preview;
    // Satu hash untuk sandi bawaan (argon2 lambat; tidak di-hash ulang per baris).
    const defaultHash = await argon2.hash(DEFAULT_ALUMNI_PASSWORD);
    const accounts: AccountSummary = { created: 0, activated: 0, kept: 0, customPassword: 0 };
    const touchedUsers: bigint[] = [];
    const programs = new Map((await this.prisma.studyProgram.findMany({ select: { id: true, pddiktiCode: true } })).map((p) => [p.pddiktiCode, p.id]));
    const activePeriods = await this.prisma.tracerPeriod.findMany({ where: { status: 'active' }, include: { studyPrograms: true } });

    for (let i = 0; i < preview.rows.length; i += CHUNK) {
      await this.prisma.$transaction(async (tx) => {
        for (const r of preview.rows.slice(i, i + CHUNK)) {
          const studyProgramId = programs.get(r.pddiktiCode)!;
          const graduationDate = new Date(`${r.graduationDate}T00:00:00Z`);
          const academic = {
            name: r.name,
            entryYear: r.entryYear,
            graduationDate,
            graduationYear: graduationDate.getUTCFullYear(),
            gpa: r.gpa,
            gender: r.gender,
            importBatchId: batchId,
          };
          const existing = await tx.alumni.findFirst({ where: { nim: r.nim, studyProgramId }, include: { user: true } });
          let alumniId: bigint;
          if (existing) {
            const contactVerified = !!(existing.user?.emailVerifiedAt || existing.user?.phoneVerifiedAt);
            const email = contactVerified ? existing.email : r.email ?? existing.email;
            const phone = contactVerified ? existing.phone : r.phone ?? existing.phone;
            await tx.alumni.update({ where: { id: existing.id }, data: { ...academic, email, phone, contactMissing: !email && !phone, deletedAt: null } });
            alumniId = existing.id;
            const u = existing.user;
            // Akun pernah dihapus admin atau belum aktif: diaktifkan lagi dengan sandi awal dari impor ini.
            if (u && (u.deletedAt || u.status === 'pending_activation')) {
              const now = new Date();
              await tx.accountActivation.updateMany({ where: { userId: u.id, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
              await tx.refreshToken.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: now } });
              await tx.user.update({
                where: { id: u.id },
                data: { deletedAt: null, status: 'active', password: r.passwordHash ?? defaultHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
              });
              touchedUsers.push(u.id);
              accounts.activated++;
              if (r.passwordHash) accounts.customPassword++;
            } else if (u) {
              accounts.kept++;
            } else {
              await this.createAccount(tx, { id: existing.id, name: r.name, nim: r.nim, pddiktiCode: r.pddiktiCode, email, phone }, r.passwordHash ?? defaultHash);
              accounts.created++;
              if (r.passwordHash) accounts.customPassword++;
            }
          } else {
            const created = await tx.alumni.create({
              data: { ...academic, nim: r.nim, studyProgramId, email: r.email, phone: r.phone, contactMissing: !r.email && !r.phone },
            });
            alumniId = created.id;
            await this.createAccount(tx, { id: created.id, name: r.name, nim: r.nim, pddiktiCode: r.pddiktiCode, email: r.email, phone: r.phone }, r.passwordHash ?? defaultHash);
            accounts.created++;
            if (r.passwordHash) accounts.customPassword++;
          }
          // C1: alumni yang masuk setelah periode aktif dan termasuk target ikut dibuatkan respons.
          const year = graduationDate.getUTCFullYear();
          for (const p of activePeriods) {
            const programOk = !p.studyPrograms.length || p.studyPrograms.some((s) => s.studyProgramId === studyProgramId);
            if (programOk && year >= p.graduationYearFrom && year <= p.graduationYearTo) {
              await tx.tracerResponse.upsert({
                where: { tracerPeriodId_alumniId: { tracerPeriodId: p.id, alumniId } },
                create: { tracerPeriodId: p.id, alumniId },
                update: {},
              });
            }
          }
        }
      }, { timeout: 120_000 });
      this.realtime.toUser(userId, 'import:progress', { batchId: batchId.toString(), status: 'importing', done: Math.min(i + CHUNK, preview.rows.length), total: preview.rows.length });
    }
    touchedUsers.forEach((id) => ActiveAccountGuard.invalidate(id));
    // Hash sandi tidak perlu disimpan lagi setelah dipakai; ringkasan akun disimpan untuk ditampilkan.
    const stored: Preview & { accounts: AccountSummary } = { rows: preview.rows.map((r) => ({ ...r, passwordHash: r.passwordHash ? 'used' : null })), errors: preview.errors, accounts };
    await this.prisma.importBatch.update({
      where: { id: batchId },
      data: { status: 'completed', completedAt: new Date(), previewPayload: stored as unknown as Prisma.InputJsonValue },
    });
    await this.audit.log({ userId, action: 'alumni.import.accounts', subjectType: 'import_batch', subjectId: batchId, newValues: { ...accounts } });
    this.realtime.toUser(userId, 'import:progress', { batchId: batchId.toString(), status: 'completed' });
  }

  /** Akun alumni aktif dengan sandi awal. Username = NIM; bila NIM sudah dipakai akun lain (prodi berbeda) = NIM.kodeprodi. */
  private async createAccount(
    tx: Prisma.TransactionClient,
    a: { id: bigint; name: string; nim: string; pddiktiCode: string; email: string | null; phone: string | null },
    passwordHash: string,
  ) {
    const usernameTaken = await tx.user.findUnique({ where: { username: a.nim }, select: { id: true } });
    const emailTaken = a.email ? await tx.user.findUnique({ where: { email: a.email }, select: { id: true } }) : null;
    const user = await tx.user.create({
      data: {
        name: a.name,
        username: usernameTaken ? `${a.nim}.${a.pddiktiCode}` : a.nim,
        email: emailTaken ? null : a.email,
        phone: a.phone,
        role: 'alumni',
        status: 'active',
        password: passwordHash,
        mustChangePassword: true,
      },
    });
    await tx.alumni.update({ where: { id: a.id }, data: { userId: user.id } });
  }

  async errorReport(admin: AuthUser, id: bigint) {
    const batch = await this.ownBatch(admin, id);
    const errors = ((batch.previewPayload ?? { errors: [] }) as unknown as Preview).errors;
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('error');
    sheet.addRow(['baris', 'nim', 'masalah']);
    sheet.getRow(1).font = { bold: true };
    errors.forEach((e) => sheet.addRow([e.row, e.nim, e.messages.join('; ')]));
    sheet.getColumn(3).width = 80;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
