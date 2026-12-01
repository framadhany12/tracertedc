import { Controller, Get, Injectable, Module, Query, Res } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import type { Response } from 'express';
import { notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { BigIntField } from '../../common/bigint-field';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { cleanProvinceName } from '../../common/region';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { AppendixRow, buildFinalReportDocx, readTemplate, ReportMeta } from './report-docx';
import { computeStats, ReportProgram, ReportQuestion, ReportRespondent } from './report-stats';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const webUrl = () => process.env.WEB_URL ?? 'http://localhost:5173';

class FinalReportQuery {
  @BigIntField() periodId: bigint;
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) studyProgramId?: bigint;
}

/**
 * Laporan Akhir Tracer Study (Word) per periode pengisian.
 * Admin prodi/jurusan: otomatis hanya prodi dalam cakupannya. Admin universitas & super admin: seluruh prodi,
 * atau satu prodi bila dipilih. Responden = respons berstatus selesai.
 */
@Injectable()
export class FinalReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async build(user: AuthUser, periodId: bigint, studyProgramId: bigint | undefined, meta: RequestMeta) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (studyProgramId && scope && !scope.includes(studyProgramId)) throw notFound('Prodi');
    const programIds = studyProgramId ? [studyProgramId] : scope; // null = semua prodi
    const alumniWhere = { deletedAt: null, ...(programIds ? { studyProgramId: { in: programIds } } : {}) };

    const period = await this.prisma.tracerPeriod.findUnique({
      where: { id: periodId },
      include: {
        questionnaire: {
          include: { sections: { orderBy: { sortOrder: 'asc' }, include: { questions: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } } } } },
        },
      },
    });
    if (!period) throw notFound('Periode tracer');

    const [targets, responses, provinces, regencies] = await Promise.all([
      this.prisma.tracerResponse.findMany({ where: { tracerPeriodId: periodId, alumni: alumniWhere }, select: { alumniId: true } }).then((rows) => rows.map((r) => r.alumniId)),
      this.prisma.tracerResponse.findMany({
        where: { tracerPeriodId: periodId, status: 'selesai', alumni: alumniWhere },
        include: { alumni: { include: { studyProgram: true } }, answers: true },
        orderBy: { alumni: { nim: 'asc' } },
      }),
      this.prisma.regionProvince.findMany(),
      this.prisma.regionRegency.findMany(),
    ]);
    const targetPrograms = await this.prisma.alumni.groupBy({ by: ['studyProgramId'], where: { id: { in: targets } }, _count: { _all: true } });
    const programs = await this.prisma.studyProgram.findMany({
      where: { id: { in: targetPrograms.map((t) => t.studyProgramId) } },
      orderBy: [{ pddiktiCode: 'asc' }],
    });

    // ---- pertanyaan & jawaban per kode
    const sections = period.questionnaire.sections;
    const questions = sections.flatMap((s) => s.questions.map((q) => ({ ...q, sectionTitle: s.title })));
    const byId = new Map(questions.map((q) => [q.id.toString(), q]));
    const reportQuestions: ReportQuestion[] = questions.map((q) => ({
      code: q.code,
      text: q.text,
      type: q.type,
      sectionTitle: q.sectionTitle,
      options: q.options.map((o) => ({ value: o.value, label: o.label })),
    }));
    const regionName = new Map<string, string>([...provinces.map((p) => [p.code, cleanProvinceName(p.name)] as const), ...regencies.map((r) => [r.code, r.name] as const)]);

    const respondents: ReportRespondent[] = [];
    const appendix: AppendixRow[] = [];
    for (const r of responses) {
      const answers: ReportRespondent['answers'] = new Map();
      const byText = new Map<string, string[]>();
      for (const ans of r.answers) {
        const q = byId.get(ans.questionId.toString());
        if (!q) continue;
        const ids = Array.isArray(ans.valueOptions) ? (ans.valueOptions as unknown[]).map(String) : [];
        const values = q.options.filter((o) => ids.includes(o.id.toString())).map((o) => o.value);
        const entry = { values, number: ans.valueNumber === null ? null : Number(ans.valueNumber), text: ans.valueText };
        // Kode ganda (bekerja/wiraswasta) hanya terisi salah satu; jangan timpa jawaban yang sudah ada.
        if (q.code && !answers.has(q.code)) answers.set(q.code, entry);
        if (!q.code) byText.set(q.text, values);
      }
      const a = r.alumni;
      respondents.push({ nim: a.nim, name: a.name, gender: a.gender, studyProgramId: a.studyProgramId.toString(), graduationYear: a.graduationYear, answers, byText });

      const f8 = answers.get('f8')?.values[0];
      const f8q = questions.find((q) => q.code === 'f8');
      const region = (code: string) => {
        const v = answers.get(code)?.text;
        return v ? `${regionName.get(v) ?? v} (${v})` : null;
      };
      appendix.push({
        nim: a.nim,
        name: a.name,
        program: `${a.studyProgram.level} ${a.studyProgram.name}`,
        graduationYear: a.graduationYear,
        status: f8q?.options.find((o) => o.value === f8)?.label ?? '–',
        organization: answers.get('f5b')?.text ?? answers.get('f18b')?.text ?? '',
        waitingMonths: answers.get('f502')?.number ?? null,
        location: [region('f5a2'), region('f5a1')].filter(Boolean).join(', '),
      });
    }

    const reportPrograms: ReportProgram[] = programs.map((p) => ({
      id: p.id.toString(),
      label: `${p.pddiktiCode} - ${p.level} ${p.name}`,
      targets: targetPrograms.find((t) => t.studyProgramId === p.id)?._count._all ?? 0,
    }));
    const stats = computeStats({ questions: reportQuestions, respondents, programs: reportPrograms });

    const institution = String(await this.settings.get('institution.name', 'Politeknik TEDC')).replace(/^Tracer Study\s+/i, '') || 'Politeknik TEDC';
    const single = programIds?.length === 1 ? await this.prisma.studyProgram.findUnique({ where: { id: programIds[0] } }) : null;
    const scopeLabel = single ? `Program Studi ${single.level} ${single.name}` : programIds ? `Program Studi ${programs.map((p) => `${p.level} ${p.name}`).join(', ') || 'dalam cakupan'}` : 'Seluruh Program Studi';
    const years = period.graduationYearFrom === period.graduationYearTo ? `${period.graduationYearTo}` : `${period.graduationYearFrom}–${period.graduationYearTo}`;
    const reportMeta: ReportMeta = {
      institution,
      academicYear: `${period.graduationYearTo}/${period.graduationYearTo + 1}`,
      scopeLabel,
      graduationYears: years,
      periodName: period.name,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      link: `${webUrl()}/tracer`,
      generatedAt: new Date(),
    };
    const buffer = await buildFinalReportDocx(readTemplate(), reportMeta, stats, appendix);
    await this.audit.log({
      userId: user.id,
      action: 'report.final_docx',
      subjectType: 'tracer_period',
      subjectId: periodId,
      newValues: { studyProgramId: studyProgramId?.toString() ?? null, scope: scopeLabel, respondents: stats.respondents },
      meta,
    });
    const slug = (single ? `${single.level}-${single.name}` : programIds ? 'cakupan' : 'semua-prodi').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { buffer, filename: `laporan-tracer-study-${period.graduationYearTo}-${slug}.docx` };
  }
}

@Controller('admin/final-report')
@Roles('admin_tracer', 'super_admin')
export class FinalReportController {
  constructor(private readonly reports: FinalReportService) {}

  @Get('docx')
  async docx(@CurrentUser() user: AuthUser, @Query() q: FinalReportQuery, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    const { buffer, filename } = await this.reports.build(user, q.periodId, q.studyProgramId, meta);
    res.setHeader('Content-Type', DOCX);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}

@Module({ controllers: [FinalReportController], providers: [FinalReportService] })
export class FinalReportModule {}
