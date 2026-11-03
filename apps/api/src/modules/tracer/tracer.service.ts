import { HttpStatus, Injectable } from '@nestjs/common';
import {
  Alumni,
  EmploymentType,
  Prisma,
  Question,
  QuestionOption,
  TracerAnswer,
  TracerStatus,
} from '@prisma/client';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope, scopedStudyProgramIds } from '../../common/admin-scope';
import { cleanProvinceName, regionLevelOf } from '../../common/region';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { RealtimeService } from '../../infra/realtime';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';
import { AuditService } from '../audit/audit.service';
import { CareerInput, CareerService } from '../career/career.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isVisible, NormalizedAnswers } from './conditions';
import { activityFromAnswer, activityOptionValues, addMonths, relevanceFromAnswer } from './kemdikti-codes';

export type AnswerValue = string | number | string[] | null;
export interface AnswerInput {
  questionId: string;
  value: AnswerValue;
}

type QuestionWithOptions = Question & { options: QuestionOption[] };
type StoredAnswer = TracerAnswer;

const CHOICE_TYPES = ['single_choice', 'multiple_choice', 'dropdown'] as const;
const isChoice = (q: Question) => (CHOICE_TYPES as readonly string[]).includes(q.type);

const questionnaireInclude = {
  sections: {
    orderBy: { sortOrder: 'asc' },
    include: {
      questions: {
        orderBy: { sortOrder: 'asc' },
        include: { options: { orderBy: { sortOrder: 'asc' } }, conditions: true },
      },
    },
  },
} satisfies Prisma.QuestionnaireInclude;

@Injectable()
export class TracerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alumniService: AlumniService,
    private readonly career: CareerService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------------------------------------------------------------- gate

  private periodTargetWhere(alumni: Alumni): Prisma.TracerPeriodWhereInput {
    return {
      graduationYearFrom: { lte: alumni.graduationYear },
      graduationYearTo: { gte: alumni.graduationYear },
      OR: [{ studyPrograms: { none: {} } }, { studyPrograms: { some: { studyProgramId: alumni.studyProgramId } } }],
    };
  }

  /**
   * Job portal terbuka bila periode wajib terbaru untuk angkatan alumni pernah disubmit.
   * Periode yang ditutup sebelum alumni selesai tetap mengunci sampai admin memperpanjang atau membuka periode baru.
   */
  async portalGate(userId: bigint): Promise<{ open: boolean; periodId: bigint | null }> {
    const alumni = await this.alumniService.forUser(userId);
    const period = await this.prisma.tracerPeriod.findFirst({
      where: {
        ...this.periodTargetWhere(alumni),
        isMandatory: true,
        status: { in: ['active', 'closed'] },
        startsAt: { lte: new Date() },
      },
      orderBy: { startsAt: 'desc' },
    });
    if (!period) return { open: true, periodId: null };
    const response = await this.prisma.tracerResponse.findUnique({
      where: { tracerPeriodId_alumniId: { tracerPeriodId: period.id, alumniId: alumni.id } },
      select: { submittedAt: true },
    });
    return { open: !!response?.submittedAt, periodId: period.id };
  }

  // ---------------------------------------------------------------- alumni

  async current(userId: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    const now = new Date();
    const period = await this.prisma.tracerPeriod.findFirst({
      where: { ...this.periodTargetWhere(alumni), status: 'active', startsAt: { lte: now } },
      orderBy: [{ isMandatory: 'desc' }, { startsAt: 'desc' }],
      include: { questionnaire: { include: questionnaireInclude } },
    });
    if (!period) {
      const gate = await this.portalGate(userId);
      return { period: null, response: null, questionnaire: null, answers: [], prefill: [], portalOpen: gate.open };
    }

    // Alumni yang diimpor setelah periode aktif dibuatkan respons saat pertama membuka.
    const response = await this.prisma.tracerResponse.upsert({
      where: { tracerPeriodId_alumniId: { tracerPeriodId: period.id, alumniId: alumni.id } },
      create: { tracerPeriodId: period.id, alumniId: alumni.id },
      update: {},
      include: { answers: true },
    });

    const questions = period.questionnaire.sections.flatMap((s) => s.questions);
    const answers = response.answers.map((a) => ({
      questionId: a.questionId.toString(),
      value: toApiValue(questions.find((q) => q.id === a.questionId)!, a),
    }));
    const prefill = response.answers.length ? [] : await this.prefillFromCareer(alumni, questions);
    const { questionnaire, ...periodFields } = period;

    return {
      period: periodFields,
      response: {
        id: response.id,
        status: response.status,
        startedAt: response.startedAt,
        lastSavedAt: response.lastSavedAt,
        submittedAt: response.submittedAt,
        reopenedAt: response.reopenedAt,
        reopenReason: response.reopenReason,
        writable: this.isWritable(period, response),
      },
      questionnaire,
      answers,
      prefill,
      portalOpen: !!response.submittedAt || (await this.portalGate(userId)).open,
    };
  }

  private isWritable(
    period: { status: string; startsAt: Date; endsAt: Date },
    response: { status: TracerStatus; reopenedAt: Date | null },
  ) {
    if (response.status === 'selesai') return false;
    if (response.reopenedAt) return true;
    const now = new Date();
    return period.status === 'active' && period.startsAt <= now && period.endsAt >= now;
  }

  private async loadOwnResponse(userId: bigint, responseId: bigint) {
    const alumni = await this.alumniService.forUser(userId);
    const response = await this.prisma.tracerResponse.findUnique({
      where: { id: responseId },
      include: { tracerPeriod: { include: { questionnaire: { include: questionnaireInclude } } } },
    });
    if (!response) throw notFound('Respons kuesioner');
    if (response.alumniId !== alumni.id) throw forbidden();
    if (response.status === 'selesai') {
      throw new AppException('VALIDATION_FAILED', 'Kuesioner sudah dikirim dan terkunci.', HttpStatus.CONFLICT);
    }
    if (!this.isWritable(response.tracerPeriod, response)) {
      throw new AppException('PERIOD_CLOSED', 'Periode tracer sudah ditutup. Hubungi admin tracer kampus.', HttpStatus.CONFLICT);
    }
    return { alumni, response };
  }

  async saveAnswers(userId: bigint, responseId: bigint, inputs: AnswerInput[]) {
    const { response } = await this.loadOwnResponse(userId, responseId);
    const questions = response.tracerPeriod.questionnaire.sections.flatMap((s) => s.questions);
    const byId = new Map(questions.map((q) => [q.id.toString(), q]));

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const input of inputs) {
        const question = byId.get(input.questionId);
        if (!question) throw new AppException('VALIDATION_FAILED', 'Pertanyaan tidak ada di kuesioner ini.');
        const data = toStoredValue(question, input.value);
        if (data?.valueText) await this.assertRegionCode(question, data.valueText, tx);
        const key = { tracerResponseId: response.id, questionId: question.id };
        if (data === null) {
          await tx.tracerAnswer.deleteMany({ where: key });
        } else {
          await tx.tracerAnswer.upsert({
            where: { tracerResponseId_questionId: key },
            create: { ...key, ...data },
            update: data,
          });
        }
      }
      await tx.tracerResponse.update({
        where: { id: response.id },
        data: {
          lastSavedAt: now,
          ...(response.status === 'belum_mengisi' ? { status: 'sedang_mengisi', startedAt: now } : {}),
        },
      });
    });
    if (response.status === 'belum_mengisi') this.realtime.emit(`admin-period:${response.tracerPeriodId}`, 'tracer:progress', { periodId: response.tracerPeriodId });
    return { lastSavedAt: now, status: response.status === 'belum_mengisi' ? 'sedang_mengisi' : response.status };
  }

  /** Isian wilayah (F5A0–F5A2) menyimpan kode master Kemdiktisaintek; kode yang tidak dikenal ditolak. */
  private async assertRegionCode(q: Question, code: string, tx: Prisma.TransactionClient) {
    const level = regionLevelOf(q.validation);
    if (!level) return;
    const found =
      level === 'country'
        ? await tx.regionCountry.findUnique({ where: { code } })
        : level === 'province'
          ? await tx.regionProvince.findUnique({ where: { code } })
          : await tx.regionRegency.findUnique({ where: { code } });
    if (!found) throw new AppException('VALIDATION_FAILED', `Pilihan wilayah untuk "${q.text}" tidak dikenal.`, HttpStatus.UNPROCESSABLE_ENTITY);
  }

  async submit(userId: bigint, responseId: bigint) {
    const { alumni, response } = await this.loadOwnResponse(userId, responseId);
    const questions = response.tracerPeriod.questionnaire.sections.flatMap((s) => s.questions);
    const stored = await this.prisma.tracerAnswer.findMany({ where: { tracerResponseId: response.id } });
    const storedById = new Map(stored.map((a) => [a.questionId.toString(), a]));

    const normalized: NormalizedAnswers = new Map();
    for (const q of questions) {
      const a = storedById.get(q.id.toString());
      if (a) normalized.set(q.id.toString(), toConditionValue(q, a));
    }

    const visible = questions.filter((q) =>
      isVisible(
        q.conditions.map((c) => ({ ...c, dependsOnQuestionId: c.dependsOnQuestionId.toString() })),
        normalized,
      ),
    );
    const missing = visible.filter((q) => q.isRequired && !storedById.has(q.id.toString()));
    if (missing.length) {
      throw new AppException('VALIDATION_FAILED', `${missing.length} pertanyaan wajib belum dijawab.`, HttpStatus.UNPROCESSABLE_ENTITY, {
        missing: missing.map((q) => ({ questionId: q.id.toString(), sectionId: q.sectionId.toString() })),
      });
    }
    const hiddenIds = questions.filter((q) => !visible.includes(q)).map((q) => q.id);
    const careerInput = buildCareerInput(visible, storedById, alumni.graduationDate);
    if (careerInput?.province && /^\d{6}$/.test(careerInput.province)) {
      // Provinsi berupa kode master wilayah → nama, karena UMP dicocokkan lewat nama provinsi.
      const province = await this.prisma.regionProvince.findUnique({ where: { code: careerInput.province } });
      careerInput.province = province && province.code !== '999999' ? cleanProvinceName(province.name) : null;
    }
    if (careerInput?.salaryAmount !== null && careerInput?.salaryAmount !== undefined && !careerInput.salaryRangeId) {
      // F505 dalam rupiah → rentang gaji master, supaya statistik rentang gaji tetap terisi.
      const amount = careerInput.salaryAmount;
      const range = await this.prisma.salaryRange.findFirst({ where: { minAmount: { lte: amount }, OR: [{ maxAmount: null }, { maxAmount: { gte: amount } }] }, orderBy: { minAmount: 'desc' } });
      careerInput.salaryRangeId = range?.id ?? null;
    }
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      if (hiddenIds.length) {
        await tx.tracerAnswer.deleteMany({ where: { tracerResponseId: response.id, questionId: { in: hiddenIds } } });
      }
      await tx.tracerResponse.update({
        where: { id: response.id },
        data: { status: 'selesai', submittedAt: now, lastSavedAt: now },
      });
      if (careerInput) await this.syncCareer(alumni.id, response.id, careerInput, tx);
      if (!response.submittedAt) {
        await this.notifications.notify(
          [userId],
          {
            type: 'tracer.completed',
            title: 'Job portal sudah terbuka',
            body: 'Terima kasih sudah mengisi tracer study. Sekarang Anda bisa melamar lowongan dari mitra kampus.',
            data: { url: '/lowongan' },
          },
          tx,
        );
      }
    });
    this.realtime.emit(`admin-period:${response.tracerPeriodId}`, 'tracer:progress', { periodId: response.tracerPeriodId });
    return { status: 'selesai' as const, submittedAt: now };
  }

  /** Jawaban yang sama dengan entri current (hasil prefill) menautkan entri itu, bukan membuat duplikat. */
  private async syncCareer(alumniId: bigint, responseId: bigint, input: CareerInput, tx: Prisma.TransactionClient) {
    const current = await tx.careerEntry.findFirst({ where: { alumniId, isCurrent: true, deletedAt: null } });
    const sameAsCurrent =
      current &&
      current.activityType === input.activityType &&
      (current.organizationName ?? '') === (input.organizationName ?? '') &&
      current.startDate.toISOString().slice(0, 10) === input.startDate.toISOString().slice(0, 10);
    if (sameAsCurrent && !current.tracerResponseId) {
      await tx.careerEntry.update({ where: { id: current.id }, data: { ...input, tracerResponseId: responseId } });
      await this.career.recalculateIku(alumniId, tx);
      return;
    }
    await this.career.upsertFromQuestionnaire(alumniId, responseId, input, tx);
  }

  private async prefillFromCareer(alumni: Alumni, questions: QuestionWithOptions[]) {
    const entry = await this.prisma.careerEntry.findFirst({ where: { alumniId: alumni.id, isCurrent: true, deletedAt: null } });
    if (!entry) return [];
    const months = (entry.startDate.getUTCFullYear() - alumni.graduationDate.getUTCFullYear()) * 12 + entry.startDate.getUTCMonth() - alumni.graduationDate.getUTCMonth();
    const source: Record<string, string | null> = {
      activity_type: entry.activityType,
      waiting_months: entry.activityType === 'bekerja' || entry.activityType === 'wiraswasta' ? String(Math.max(0, months)) : null,
      salary_amount: entry.salaryAmount?.toString() ?? null,
      employment_type: entry.employmentType,
      organization_name: entry.organizationName,
      position: entry.position,
      start_date: entry.startDate.toISOString().slice(0, 10),
      salary_range_id: entry.salaryRangeId?.toString() ?? null,
      field_relevance: entry.fieldRelevance,
      province: entry.province,
    };
    return questions.flatMap<AnswerInput>((q) => {
      const raw = q.mapsTo ? source[q.mapsTo] : null;
      if (!raw) return [];
      if (isChoice(q)) {
        // F8 berkode Kemdikti: terjemahkan nilai internal ke kode. F14 berkode tidak diisi otomatis karena 5 tingkat ≠ 3 tingkat internal.
        const candidates = q.mapsTo === 'activity_type' ? activityOptionValues(raw as Parameters<typeof activityOptionValues>[0]) : [raw];
        const option = q.options.find((o) => candidates.includes(o.value));
        return option ? [{ questionId: q.id.toString(), value: [option.id.toString()] }] : [];
      }
      if (q.type === 'number') return [{ questionId: q.id.toString(), value: Number(raw) }];
      return [{ questionId: q.id.toString(), value: raw }];
    });
  }

  // ---------------------------------------------------------------- admin

  async listPeriods() {
    return this.prisma.tracerPeriod.findMany({
      orderBy: { startsAt: 'desc' },
      include: { questionnaire: { select: { id: true, title: true, version: true } }, studyPrograms: { select: { studyProgramId: true } }, _count: { select: { responses: true } } },
    });
  }

  async activate(user: AuthUser, periodId: bigint, meta: RequestMeta) {
    if (!(await isUniversityScope(this.prisma, user))) throw forbidden('Periode dikelola admin tingkat universitas.');
    const period = await this.prisma.tracerPeriod.findUnique({
      where: { id: periodId },
      include: { studyPrograms: true, questionnaire: { include: { _count: { select: { questions: true } } } } },
    });
    if (!period) throw notFound('Periode tracer');
    if (!period.questionnaire._count.questions) {
      throw new AppException('VALIDATION_FAILED', 'Kuesioner periode ini belum punya pertanyaan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (period.status !== 'draft') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya periode draft yang bisa diaktifkan.', HttpStatus.CONFLICT);
    }
    if (period.endsAt <= period.startsAt) {
      throw new AppException('VALIDATION_FAILED', 'Tanggal selesai harus setelah tanggal mulai.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const programIds = period.studyPrograms.map((p) => p.studyProgramId);
    const targets = await this.prisma.alumni.findMany({
      where: {
        deletedAt: null,
        graduationYear: { gte: period.graduationYearFrom, lte: period.graduationYearTo },
        ...(programIds.length ? { studyProgramId: { in: programIds } } : {}),
      },
      select: { id: true },
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.tracerPeriod.update({ where: { id: period.id }, data: { status: 'active' } });
      await tx.questionnaire.update({ where: { id: period.questionnaireId }, data: { isLocked: true } });
      await tx.tracerResponse.createMany({
        data: targets.map((t) => ({ tracerPeriodId: period.id, alumniId: t.id })),
        skipDuplicates: true,
      });
      await this.audit.log(
        { userId: user.id, action: 'tracer_period.activate', subjectType: 'tracer_period', subjectId: period.id, newValues: { targets: targets.length }, meta },
        tx,
      );
    });
    return { status: 'active', targets: targets.length };
  }

  async close(user: AuthUser, periodId: bigint, meta: RequestMeta) {
    if (!(await isUniversityScope(this.prisma, user))) throw forbidden('Periode dikelola admin tingkat universitas.');
    const period = await this.prisma.tracerPeriod.findUnique({ where: { id: periodId } });
    if (!period) throw notFound('Periode tracer');
    if (period.status !== 'active') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya periode aktif yang bisa ditutup.', HttpStatus.CONFLICT);
    }
    await this.prisma.tracerPeriod.update({ where: { id: periodId }, data: { status: 'closed' } });
    await this.audit.log({ userId: user.id, action: 'tracer_period.close', subjectType: 'tracer_period', subjectId: periodId, meta });
    return { status: 'closed' };
  }

  /** Angka per prodi dihitung di database, bukan di frontend. */
  async monitoring(user: AuthUser, periodId: bigint) {
    const period = await this.prisma.tracerPeriod.findUnique({ where: { id: periodId } });
    if (!period) throw notFound('Periode tracer');
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (scope !== null && !scope.length) return { period, rows: [] };

    const scopeSql = scope === null ? Prisma.empty : Prisma.sql`AND a.study_program_id IN (${Prisma.join(scope)})`;
    const rows = await this.prisma.$queryRaw<
      {
        study_program_id: bigint;
        total: bigint;
        belum: unknown;
        sedang: unknown;
        selesai: unknown;
        contact_missing: unknown;
        iku1: unknown;
        avg_wait: unknown;
      }[]
    >(Prisma.sql`
      SELECT a.study_program_id,
             COUNT(*) AS total,
             SUM(r.status = 'belum_mengisi') AS belum,
             SUM(r.status = 'sedang_mengisi') AS sedang,
             SUM(r.status = 'selesai') AS selesai,
             SUM(a.contact_missing) AS contact_missing,
             SUM(r.status = 'selesai' AND s.counts_for_iku1 = 1) AS iku1,
             AVG(CASE WHEN r.status = 'selesai' THEN s.waiting_months END) AS avg_wait
      FROM tracer_responses r
      JOIN alumni a ON a.id = r.alumni_id AND a.deleted_at IS NULL
      LEFT JOIN alumni_iku_snapshots s ON s.alumni_id = a.id
      WHERE r.tracer_period_id = ${periodId} ${scopeSql}
      GROUP BY a.study_program_id`);

    const programs = await this.prisma.studyProgram.findMany({
      where: { id: { in: rows.map((r) => r.study_program_id) } },
      select: { id: true, name: true, level: true, pddiktiCode: true },
    });
    const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
    return {
      period,
      rows: rows
        .map((r) => ({
          studyProgram: programs.find((p) => p.id === r.study_program_id)!,
          total: num(r.total),
          belumMengisi: num(r.belum),
          sedangMengisi: num(r.sedang),
          selesai: num(r.selesai),
          contactMissing: num(r.contact_missing),
          iku1Count: num(r.iku1),
          avgWaitingMonths: r.avg_wait === null ? null : Math.round(num(r.avg_wait) * 10) / 10,
        }))
        .sort((a, b) => a.selesai / a.total - b.selesai / b.total),
    };
  }

  async responses(user: AuthUser, periodId: bigint, filters: { status?: TracerStatus; studyProgramId?: bigint }) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (filters.studyProgramId && scope !== null && !scope.includes(filters.studyProgramId)) throw forbidden();
    const studyProgramId = filters.studyProgramId ?? (scope === null ? undefined : { in: scope });
    return this.prisma.tracerResponse.findMany({
      where: { tracerPeriodId: periodId, status: filters.status, alumni: { deletedAt: null, studyProgramId } },
      include: {
        alumni: {
          select: { id: true, nim: true, name: true, email: true, phone: true, contactMissing: true, graduationYear: true, studyProgram: { select: { name: true } } },
        },
      },
      orderBy: [{ status: 'asc' }, { alumni: { name: 'asc' } }],
      take: 200,
    });
  }

  async reopen(user: AuthUser, responseId: bigint, reason: string, meta: RequestMeta) {
    const response = await this.prisma.tracerResponse.findUnique({ where: { id: responseId }, include: { alumni: true } });
    if (!response) throw notFound('Respons kuesioner');
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (scope !== null && !scope.includes(response.alumni.studyProgramId)) throw forbidden();
    if (response.status !== 'selesai') {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya respons yang sudah selesai yang bisa dibuka ulang.', HttpStatus.CONFLICT);
    }
    // Satu-satunya jalur status mundur; submittedAt dipertahankan agar job portal tetap terbuka.
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.tracerResponse.update({
        where: { id: response.id },
        data: { status: 'sedang_mengisi', reopenedAt: now, reopenedById: user.id, reopenReason: reason },
      });
      await this.audit.log(
        {
          userId: user.id,
          action: 'tracer_response.reopen',
          subjectType: 'tracer_response',
          subjectId: response.id,
          oldValues: { status: response.status },
          newValues: { status: 'sedang_mengisi', reason },
          meta,
        },
        tx,
      );
      if (response.alumni.userId) {
        await this.notifications.notify(
          [response.alumni.userId],
          { type: 'tracer.reopened', title: 'Kuesioner dibuka ulang untuk koreksi', body: reason, data: { url: '/tracer' } },
          tx,
        );
      }
    });
    return { status: 'sedang_mengisi' };
  }
}

// ---------------------------------------------------------------- value mapping

function toStoredValue(q: Question & { options: QuestionOption[] }, value: AnswerValue) {
  if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) return null;
  const invalid = () => new AppException('VALIDATION_FAILED', `Jawaban untuk "${q.text}" tidak valid.`, HttpStatus.UNPROCESSABLE_ENTITY);

  if (isChoice(q)) {
    const ids = (Array.isArray(value) ? value : [String(value)]).map(String);
    if (q.type !== 'multiple_choice' && ids.length > 1) throw invalid();
    if (!ids.every((id) => q.options.some((o) => o.id.toString() === id))) throw invalid();
    return { valueOptions: ids, valueText: null, valueNumber: null, valueDate: null };
  }
  if (q.type === 'number' || q.type === 'scale') {
    const n = Number(value);
    if (!Number.isFinite(n)) throw invalid();
    const rule = (q.validation ?? {}) as { min?: number; max?: number };
    if ((rule.min !== undefined && n < rule.min) || (rule.max !== undefined && n > rule.max)) throw invalid();
    return { valueNumber: new Prisma.Decimal(n), valueText: null, valueOptions: Prisma.DbNull, valueDate: null };
  }
  if (q.type === 'date') {
    const d = new Date(`${String(value)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) throw invalid();
    return { valueDate: d, valueText: null, valueNumber: null, valueOptions: Prisma.DbNull };
  }
  const text = String(value).trim();
  if (!text) return null;
  return { valueText: text.slice(0, 10_000), valueNumber: null, valueDate: null, valueOptions: Prisma.DbNull };
}

function toApiValue(q: Question, a: StoredAnswer): AnswerValue {
  if (isChoice(q)) return ((a.valueOptions as string[] | null) ?? []).map(String);
  if (q.type === 'number' || q.type === 'scale') return a.valueNumber === null ? null : Number(a.valueNumber);
  if (q.type === 'date') return a.valueDate ? a.valueDate.toISOString().slice(0, 10) : null;
  return a.valueText;
}

function toConditionValue(q: QuestionWithOptions, a: StoredAnswer): string[] | string {
  if (isChoice(q)) {
    const ids = ((a.valueOptions as string[] | null) ?? []).map(String);
    return q.options.filter((o) => ids.includes(o.id.toString())).map((o) => o.value);
  }
  const v = toApiValue(q, a);
  return v === null ? '' : String(v);
}

function buildCareerInput(visible: QuestionWithOptions[], answers: Map<string, StoredAnswer>, graduationDate: Date): CareerInput | null {
  const fields: Record<string, string> = {};
  for (const q of visible) {
    const a = answers.get(q.id.toString());
    if (!q.mapsTo || !a) continue;
    const v = toConditionValue(q, a);
    const scalar = Array.isArray(v) ? v[0] : v;
    if (scalar) fields[q.mapsTo] = scalar;
  }
  const activity = activityFromAnswer(fields.activity_type);
  if (!activity) return null;

  const waiting = fields.waiting_months !== undefined ? Number(fields.waiting_months) : NaN;
  const startDate = fields.start_date
    ? new Date(`${fields.start_date}T00:00:00Z`)
    : Number.isFinite(waiting)
      ? addMonths(graduationDate, Math.max(0, Math.floor(waiting)))
      : new Date(new Date().toISOString().slice(0, 10));
  const enumOrNull = <T extends string>(value: string | undefined, allowed: Record<string, T>) =>
    value && (Object.values(allowed) as string[]).includes(value) ? (value as T) : null;

  return {
    activityType: activity,
    employmentType: enumOrNull(fields.employment_type, EmploymentType),
    organizationName: fields.organization_name ?? null,
    position: fields.position ?? null,
    salaryRangeId: fields.salary_range_id && /^\d+$/.test(fields.salary_range_id) ? BigInt(fields.salary_range_id) : null,
    salaryAmount: fields.salary_amount && /^\d+(\.0+)?$/.test(fields.salary_amount) ? BigInt(fields.salary_amount.split('.')[0]) : null,
    fieldRelevance: relevanceFromAnswer(fields.field_relevance),
    province: fields.province ?? null,
    startDate,
  };
}
