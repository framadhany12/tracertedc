import { Body, Controller, Get, HttpStatus, Injectable, Module, OnModuleInit, Param, Post, Put } from '@nestjs/common';
import { ExportFormat, ExportSourceType, ExportType, Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import ExcelJS from 'exceljs';
import { AppException, notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { regionCodeIndex, regionLevelOf } from '../../common/region';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { QueueService } from '../../infra/queue.service';
import { RealtimeService } from '../../infra/realtime';
import { StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { TracerService } from '../tracer/tracer.service';
import { buildExport, BuiltExport, ExportRecord, MappingColumn } from './export-builder';

const KEEP_DAYS = 7;

/** kode = kolom berkode sesuai template Kemdiktisaintek; pertanyaan = kolom berjudul kalimat pertanyaan (format kampus). */
export type LabelMode = 'kode' | 'pertanyaan';

interface ExportFilters {
  periodId?: string;
  studyProgramId?: string;
  scope?: string[] | null;
  labelMode?: LabelMode;
}

const ALUMNI_LABELS: Record<string, string> = {
  nim: 'NIM',
  name: 'Nama lulusan',
  pddikti_code: 'Kode program studi',
  study_program_name: 'Program studi',
  graduation_year: 'Tahun lulus',
  email: 'Email',
  phone: 'Nomor HP',
  domicile_province: 'Provinsi domisili',
  domicile_province_code: 'Kode provinsi domisili',
  domicile_city: 'Kabupaten/kota domisili',
  domicile_city_code: 'Kode kabupaten/kota domisili',
};

@Injectable()
export class ExportsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly tracer: TracerService,
  ) {}

  onModuleInit() {
    this.queue.register('exports', async (_name, data: { exportId: string }) => this.process(BigInt(data.exportId)));
  }

  async request(user: AuthUser, type: ExportType, format: ExportFormat, periodId: bigint | undefined, studyProgramId: bigint | undefined, meta: RequestMeta, labelMode: LabelMode = 'kode') {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (studyProgramId && scope && !scope.includes(studyProgramId)) throw notFound('Prodi');
    if ((type === 'kemdikti' || type === 'statistik') && !periodId) {
      throw new AppException('VALIDATION_FAILED', 'Pilih periode tracer.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    let templateVersion: string | null = null;
    if (type === 'kemdikti' && labelMode === 'kode') {
      const active = await this.prisma.kemdiktiExportMapping.findFirst({ where: { isActiveVersion: true } });
      if (!active) throw new AppException('VALIDATION_FAILED', 'Belum ada pemetaan kolom Kemdiktisaintek yang aktif. Hubungi super admin.', HttpStatus.UNPROCESSABLE_ENTITY);
      templateVersion = active.templateVersion;
    }
    const filters: ExportFilters = {
      periodId: periodId?.toString(),
      studyProgramId: studyProgramId?.toString(),
      scope: scope?.map(String) ?? null,
      ...(type === 'kemdikti' ? { labelMode } : {}),
    };
    const job = await this.prisma.exportJob.create({ data: { requestedById: user.id, type, format, templateVersion, filters: filters as Prisma.InputJsonValue } });
    await this.audit.log({ userId: user.id, action: 'export.request', subjectType: 'export_job', subjectId: job.id, newValues: { type, format, ...filters, scope: undefined }, meta });
    await this.queue.add('exports', type, { exportId: job.id.toString() });
    return job;
  }

  private async process(id: bigint) {
    const job = await this.prisma.exportJob.findUniqueOrThrow({ where: { id } });
    if (job.status !== 'queued') return;
    await this.prisma.exportJob.update({ where: { id }, data: { status: 'processing' } });
    try {
      const filters = (job.filters ?? {}) as ExportFilters;
      const built =
        job.type === 'kemdikti'
          ? filters.labelMode === 'pertanyaan'
            ? await this.kemdiktiByQuestion(filters)
            : await this.kemdikti(job.templateVersion!, filters)
          : job.type === 'statistik' ? await this.statistik(job.requestedById, filters) : await this.alumniList(filters);
      const buffer = await this.write(built, job.format, job.type === 'kemdikti' && filters.labelMode !== 'pertanyaan');
      const path = await this.storage.save('exports', `export.${job.format}`, buffer);
      await this.prisma.exportJob.update({
        where: { id },
        data: { status: 'completed', filePath: path, rowCount: built.rows.length, warningCount: built.warnings.length, expiresAt: new Date(Date.now() + KEEP_DAYS * 86_400_000) },
      });
      this.realtime.toUser(job.requestedById, 'export:ready', { exportId: id.toString() });
      await this.notifications.notify([job.requestedById], {
        type: 'export.ready',
        title: 'Berkas ekspor siap diunduh',
        body: `${built.rows.length} baris${built.warnings.length ? `, ${built.warnings.length} perlu dilengkapi` : ''}. Tersedia ${KEEP_DAYS} hari.`,
        data: { url: '/admin/ekspor' },
      });
    } catch (err) {
      await this.prisma.exportJob.update({ where: { id }, data: { status: 'failed', errorMessage: (err as Error).message } });
      await this.notifications.notify([job.requestedById], { type: 'export.failed', title: 'Ekspor gagal', body: (err as Error).message.slice(0, 400), data: { url: '/admin/ekspor' } });
    }
  }

  private scopeWhere(filters: ExportFilters): Prisma.AlumniWhereInput {
    const ids = filters.studyProgramId ? [BigInt(filters.studyProgramId)] : filters.scope ? filters.scope.map((s) => BigInt(s)) : null;
    return { deletedAt: null, ...(ids ? { studyProgramId: { in: ids } } : {}) };
  }

  private loadResponses(filters: ExportFilters) {
    return this.prisma.tracerResponse.findMany({
      where: { tracerPeriodId: BigInt(filters.periodId!), status: 'selesai', alumni: this.scopeWhere(filters) },
      include: {
        alumni: { include: { studyProgram: true, ikuSnapshot: { include: { salaryRange: true } } } },
        answers: { include: { question: { include: { options: true } } } },
      },
      orderBy: { alumni: { nim: 'asc' } },
    });
  }

  private async kemdikti(version: string, filters: ExportFilters): Promise<BuiltExport> {
    const mappings = (await this.prisma.kemdiktiExportMapping.findMany({ where: { templateVersion: version } })) as unknown as MappingColumn[];
    const responses = await this.loadResponses(filters);
    const ctx = { kode_pt: String(await this.settings.get('institution.pddikti_code', '')) };
    const records: ExportRecord[] = responses.map((r) => {
      const a = r.alumni;
      const answers: Record<string, string | null> = {};
      for (const ans of r.answers) {
        const q = ans.question;
        // Kode ganda (bekerja/wirausaha/studi): hanya satu yang terisi karena jawaban tersembunyi dihapus saat kirim.
        if (!q.code || answers[q.code] != null) continue;
        if (ans.valueOptions) {
          const ids = (ans.valueOptions as string[]).map(String);
          answers[q.code] = q.options.filter((o) => ids.includes(o.id.toString())).map((o) => o.value).join(';');
        } else if (ans.valueDate) answers[q.code] = ans.valueDate.toISOString().slice(0, 10);
        else if (ans.valueNumber !== null) answers[q.code] = String(Number(ans.valueNumber));
        else answers[q.code] = ans.valueText;
      }
      const s = a.ikuSnapshot;
      return {
        alumni: {
          nim: a.nim,
          name: a.name,
          email: a.email,
          phone: a.phone,
          gender: a.gender,
          entry_year: a.entryYear,
          graduation_year: a.graduationYear,
          graduation_date: a.graduationDate.toISOString().slice(0, 10),
          gpa: a.gpa === null ? null : Number(a.gpa).toFixed(2),
          pddikti_code: a.studyProgram.pddiktiCode,
          study_program_name: a.studyProgram.name,
        },
        answers,
        iku: {
          current_activity: s?.currentActivity ?? null,
          waiting_months: s?.waitingMonths ?? null,
          field_relevance: s?.fieldRelevance ?? null,
          salary_range_code: s?.salaryRange?.kemdiktiCode ?? null,
          meets_salary_threshold: s?.meetsSalaryThreshold ?? null,
          counts_for_iku1: s?.countsForIku1 ?? null,
        },
      };
    });
    return buildExport(mappings, records, ctx);
  }

  /** Format kampus: satu kolom per pertanyaan (urutan kuesioner), judul = kalimat pertanyaan, nilai = label jawaban. */
  private async kemdiktiByQuestion(filters: ExportFilters): Promise<BuiltExport> {
    const period = await this.prisma.tracerPeriod.findUniqueOrThrow({
      where: { id: BigInt(filters.periodId!) },
      include: {
        questionnaire: {
          include: { sections: { orderBy: { sortOrder: 'asc' }, include: { questions: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } } } } },
        },
      },
    });
    const sections = period.questionnaire.sections;
    const questions = sections.flatMap((s) => s.questions);
    const identity = ['nim', 'name', 'pddikti_code', 'study_program_name', 'graduation_year', 'email', 'phone', 'domicile_province', 'domicile_province_code', 'domicile_city', 'domicile_city_code'];
    const responses = await this.loadResponses(filters);
    // Isian wilayah disimpan sebagai kode; format kampus menampilkan namanya.
    const [countries, provinces, regencies] = await Promise.all([
      this.prisma.regionCountry.findMany(),
      this.prisma.regionProvince.findMany(),
      this.prisma.regionRegency.findMany(),
    ]);
    const regionName = { country: new Map(countries.map((x) => [x.code, x.name])), province: new Map(provinces.map((x) => [x.code, x.name])), regency: new Map(regencies.map((x) => [x.code, x.name])) };
    const codes = regionCodeIndex(provinces, regencies);
    const rows = responses.map((r) => {
      const a = r.alumni;
      const alumni: Record<string, string | number | null> = {
        nim: a.nim,
        name: a.name,
        pddikti_code: a.studyProgram.pddiktiCode,
        study_program_name: `${a.studyProgram.level} ${a.studyProgram.name}`,
        graduation_year: a.graduationYear,
        email: a.email,
        phone: a.phone,
        domicile_province: a.province,
        domicile_province_code: codes.provinceCode(a.province),
        domicile_city: a.city,
        domicile_city_code: codes.regencyCode(a.province, a.city),
      };
      const byQuestion = new Map(r.answers.map((ans) => [ans.questionId.toString(), ans]));
      // Isian wilayah: dua kolom, nama lalu kode master Kemdiktisaintek.
      const answers = questions.flatMap((q): (string | number | null)[] => {
        const ans = byQuestion.get(q.id.toString());
        const level = regionLevelOf(q.validation);
        if (level) return [ans?.valueText ? (regionName[level].get(ans.valueText) ?? ans.valueText) : null, ans?.valueText ?? null];
        if (!ans) return [null];
        return [answerValue(q, ans)];
      });
      return [...identity.map((k) => alumni[k] ?? null), ...answers];
    });
    // Kalimat yang sama bisa muncul di dua bagian; nama bagian ditambahkan supaya judul kolom unik.
    const counts = new Map<string, number>();
    questions.forEach((q) => counts.set(q.text, (counts.get(q.text) ?? 0) + 1));
    const sectionTitle = new Map(sections.map((s) => [s.id.toString(), s.title]));
    const title = (q: (typeof questions)[number]) => (counts.get(q.text)! > 1 ? `${q.text} (${sectionTitle.get(q.sectionId.toString())})` : q.text);
    const header = [
      ...identity.map((k) => ALUMNI_LABELS[k]),
      ...questions.flatMap((q) => (regionLevelOf(q.validation) ? [title(q), `${title(q)} (kode wilayah)`] : [title(q)])),
    ];
    return { header, rows, warnings: [] };

    function answerValue(q: (typeof questions)[number], ans: (typeof responses)[number]['answers'][number]): string | number | null {
      if (ans.valueOptions) {
        const ids = (ans.valueOptions as string[]).map(String);
        return q.options.filter((o) => ids.includes(o.id.toString())).map((o) => o.label).join('; ') || null;
      }
      if (ans.valueDate) return ans.valueDate.toISOString().slice(0, 10);
      if (ans.valueNumber !== null) return Number(ans.valueNumber);
      return ans.valueText;
    }
  }

  private async statistik(userId: bigint, filters: ExportFilters): Promise<BuiltExport> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const { rows } = await this.tracer.monitoring({ id: user.id, role: user.role, name: user.name }, BigInt(filters.periodId!));
    return {
      header: ['kode_prodi', 'prodi', 'jumlah_target', 'selesai', 'sedang_mengisi', 'belum_mengisi', 'response_rate_persen', 'tanpa_kontak', 'memenuhi_iku1', 'capaian_iku1_persen', 'rata_masa_tunggu_bulan'],
      rows: rows
        .filter((r) => !filters.studyProgramId || r.studyProgram.id.toString() === filters.studyProgramId)
        .map((r) => [
          r.studyProgram.pddiktiCode,
          `${r.studyProgram.level} ${r.studyProgram.name}`,
          r.total,
          r.selesai,
          r.sedangMengisi,
          r.belumMengisi,
          r.total ? Math.round((r.selesai / r.total) * 1000) / 10 : 0,
          r.contactMissing,
          r.iku1Count,
          r.selesai ? Math.round((r.iku1Count / r.selesai) * 1000) / 10 : null,
          r.avgWaitingMonths,
        ]),
      warnings: [],
    };
  }

  private async alumniList(filters: ExportFilters): Promise<BuiltExport> {
    const [alumni, provinces, regencies] = await Promise.all([
      this.prisma.alumni.findMany({
        where: this.scopeWhere(filters),
        include: { studyProgram: true, user: { select: { status: true } }, ikuSnapshot: true },
        orderBy: [{ graduationYear: 'desc' }, { nim: 'asc' }],
      }),
      this.prisma.regionProvince.findMany(),
      this.prisma.regionRegency.findMany(),
    ]);
    const codes = regionCodeIndex(provinces, regencies);
    return {
      header: ['nim', 'nama', 'kode_prodi', 'prodi', 'tahun_lulus', 'ipk', 'email', 'no_hp', 'provinsi_domisili', 'kode_provinsi', 'kabupaten_kota_domisili', 'kode_kabupaten_kota', 'status_akun', 'kegiatan_saat_ini', 'masa_tunggu_bulan'],
      rows: alumni.map((a) => [
        a.nim,
        a.name,
        a.studyProgram.pddiktiCode,
        a.studyProgram.name,
        a.graduationYear,
        a.gpa === null ? null : Number(a.gpa).toFixed(2),
        a.email,
        a.phone,
        a.province,
        codes.provinceCode(a.province),
        a.city,
        codes.regencyCode(a.province, a.city),
        a.user?.status ?? 'belum_dibuat',
        a.ikuSnapshot?.currentActivity ?? 'belum_diketahui',
        a.ikuSnapshot?.waitingMonths ?? null,
      ]),
      warnings: [],
    };
  }

  private async write(built: BuiltExport, format: ExportFormat, withWarnings: boolean) {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('data');
    sheet.addRow(built.header);
    built.rows.forEach((r) => sheet.addRow(r));
    if (format === 'csv') return Buffer.from(await wb.csv.writeBuffer({ formatterOptions: { writeBOM: true } }));
    sheet.getRow(1).font = { bold: true };
    if (withWarnings) {
      const w = wb.addWorksheet('peringatan');
      w.addRow(['baris', 'nim', 'kolom_wajib_kosong']);
      built.warnings.forEach((x) => w.addRow([x.row, x.nim, x.columns.join(', ')]));
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  list(user: AuthUser) {
    return this.prisma.exportJob.findMany({
      where: user.role === 'super_admin' ? {} : { requestedById: user.id },
      select: { id: true, type: true, format: true, templateVersion: true, filters: true, status: true, rowCount: true, warningCount: true, expiresAt: true, errorMessage: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async downloadUrl(user: AuthUser, id: bigint, meta: RequestMeta) {
    const job = await this.prisma.exportJob.findUnique({ where: { id } });
    if (!job || (user.role !== 'super_admin' && job.requestedById !== user.id)) throw notFound('Ekspor');
    if (job.status !== 'completed' || !job.filePath) throw new AppException('VALIDATION_FAILED', 'Berkas belum siap.', HttpStatus.CONFLICT);
    if (job.expiresAt && job.expiresAt < new Date()) throw new AppException('TOKEN_EXPIRED', 'Berkas sudah dihapus setelah 7 hari. Buat ekspor baru.', HttpStatus.GONE);
    await this.audit.log({ userId: user.id, action: 'export.download', subjectType: 'export_job', subjectId: id, meta });
    return { url: this.storage.signedUrl(job.filePath, `ekspor-${job.type}-${job.id}.${job.format}`) };
  }

  // ---- pemetaan (super admin)

  mappings() {
    return this.prisma.kemdiktiExportMapping.findMany({ orderBy: [{ templateVersion: 'desc' }, { columnOrder: 'asc' }] });
  }

  async replaceVersion(version: string, columns: Omit<MappingColumn, 'columnOrder'>[]) {
    await this.prisma.$transaction([
      this.prisma.kemdiktiExportMapping.deleteMany({ where: { templateVersion: version } }),
      this.prisma.kemdiktiExportMapping.createMany({
        data: columns.map((c, i) => ({ templateVersion: version, columnOrder: i + 1, columnHeader: c.columnHeader, sourceType: c.sourceType, sourceKey: c.sourceKey, valueMap: c.valueMap ?? undefined, isRequired: c.isRequired })),
      }),
    ]);
    return this.prisma.kemdiktiExportMapping.findMany({ where: { templateVersion: version }, orderBy: { columnOrder: 'asc' } });
  }

  async activateVersion(version: string, user: AuthUser, meta: RequestMeta) {
    if (!(await this.prisma.kemdiktiExportMapping.count({ where: { templateVersion: version } }))) throw notFound('Versi pemetaan');
    await this.prisma.$transaction([
      this.prisma.kemdiktiExportMapping.updateMany({ data: { isActiveVersion: false } }),
      this.prisma.kemdiktiExportMapping.updateMany({ where: { templateVersion: version }, data: { isActiveVersion: true } }),
    ]);
    await this.audit.log({ userId: user.id, action: 'export_mapping.activate', newValues: { version }, meta });
    return { active: version };
  }
}

class ExportDto {
  @IsEnum(ExportType) type: ExportType;
  @IsOptional() @IsEnum(ExportFormat) format?: ExportFormat;
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) periodId?: bigint;
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) studyProgramId?: bigint;
  @IsOptional() @IsIn(['kode', 'pertanyaan']) labelMode?: LabelMode;
}

class MappingColumnDto {
  @IsString() @MaxLength(100) columnHeader: string;
  @IsEnum(ExportSourceType) sourceType: ExportSourceType;
  @IsOptional() @IsString() @MaxLength(100) sourceKey: string | null;
  @IsOptional() @IsObject() valueMap: Record<string, string> | null;
  @IsBoolean() isRequired: boolean;
}

class MappingVersionDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => MappingColumnDto) columns: MappingColumnDto[];
}

@Controller()
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Roles('admin_tracer', 'super_admin')
  @Post('admin/exports')
  request(@CurrentUser() u: AuthUser, @Body() dto: ExportDto, @ReqMeta() meta: RequestMeta) {
    return this.exports.request(u, dto.type, dto.format ?? 'xlsx', dto.periodId, dto.studyProgramId, meta, dto.labelMode ?? 'kode');
  }

  @Roles('admin_tracer', 'super_admin')
  @Get('admin/exports')
  list(@CurrentUser() u: AuthUser) {
    return this.exports.list(u);
  }

  @Roles('admin_tracer', 'super_admin')
  @Get('admin/exports/:id/download')
  download(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.exports.downloadUrl(u, id, meta);
  }

  @Roles('super_admin')
  @Get('super-admin/export-mappings')
  mappings() {
    return this.exports.mappings();
  }

  @Roles('super_admin')
  @Put('super-admin/export-mappings/:version')
  replace(@Param('version') version: string, @Body() dto: MappingVersionDto) {
    if (!/^[\w.-]{1,20}$/.test(version)) throw new AppException('VALIDATION_FAILED', 'Nama versi tidak valid.', HttpStatus.UNPROCESSABLE_ENTITY);
    return this.exports.replaceVersion(version, dto.columns);
  }

  @Roles('super_admin')
  @Post('super-admin/export-mappings/:version/activate')
  activate(@CurrentUser() u: AuthUser, @Param('version') version: string, @ReqMeta() meta: RequestMeta) {
    return this.exports.activateVersion(version, u, meta);
  }
}

@Module({ controllers: [ExportsController], providers: [ExportsService], exports: [ExportsService] })
export class ExportsModule {}

