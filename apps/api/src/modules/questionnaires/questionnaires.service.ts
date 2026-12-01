import { HttpStatus, Injectable } from '@nestjs/common';
import type { ConditionOperator, Prisma, QuestionnaireType, QuestionType } from '@prisma/client';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export const MAPS_TO = ['activity_type', 'employment_type', 'organization_name', 'position', 'start_date', 'waiting_months', 'salary_range_id', 'salary_amount', 'field_relevance', 'province'] as const;
const CHOICE: QuestionType[] = ['single_choice', 'multiple_choice', 'dropdown'];

export interface QuestionInput {
  type: QuestionType;
  text: string;
  helpText?: string | null;
  isRequired?: boolean;
  code?: string | null;
  mapsTo?: string | null;
  validation?: { min?: number; max?: number } | null;
  options?: { label: string; value: string }[];
}

export interface ConditionInput {
  dependsOnQuestionId: bigint;
  operator: ConditionOperator;
  value?: unknown;
  groupNo?: number;
}

export interface PeriodInput {
  name: string;
  questionnaireId: bigint;
  graduationYearFrom: number;
  graduationYearTo: number;
  startsAt: Date;
  endsAt: Date;
  isMandatory?: boolean;
  studyProgramIds?: bigint[];
  autoReminderDays?: number[];
}

const tree = {
  sections: {
    orderBy: { sortOrder: 'asc' },
    include: { questions: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } }, conditions: true } } },
  },
} satisfies Prisma.QuestionnaireInclude;

const locked = () =>
  new AppException('VALIDATION_FAILED', 'Kuesioner ini sudah dipakai periode aktif dan terkunci. Buat versi baru untuk mengubahnya.', HttpStatus.CONFLICT);

@Injectable()
export class QuestionnairesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** C1 hanya untuk admin scope universitas dan super admin. */
  async assertEditor(user: AuthUser) {
    if (!(await isUniversityScope(this.prisma, user))) throw forbidden('Kuesioner dan periode dikelola admin tingkat universitas.');
  }

  list() {
    return this.prisma.questionnaire.findMany({
      orderBy: [{ title: 'asc' }, { version: 'desc' }],
      include: { _count: { select: { questions: true, tracerPeriods: true } } },
    });
  }

  async get(id: bigint) {
    const q = await this.prisma.questionnaire.findUnique({ where: { id }, include: tree });
    if (!q) throw notFound('Kuesioner');
    return q;
  }

  async create(user: AuthUser, title: string, type: QuestionnaireType) {
    await this.assertEditor(user);
    return this.prisma.questionnaire.create({ data: { title, type, createdById: user.id } });
  }

  private async editable(questionnaireId: bigint) {
    const q = await this.prisma.questionnaire.findUnique({ where: { id: questionnaireId } });
    if (!q) throw notFound('Kuesioner');
    if (q.isLocked) throw locked();
    return q;
  }

  async rename(user: AuthUser, id: bigint, title: string) {
    await this.assertEditor(user);
    await this.editable(id);
    return this.prisma.questionnaire.update({ where: { id }, data: { title } });
  }

  /**
   * Hapus kuesioner beserta bagian, pertanyaan, opsi, dan kondisinya (cascade).
   * Hanya boleh bila belum terkunci, belum dipakai periode mana pun, dan belum punya jawaban,
   * supaya data tracer yang sudah masuk tidak ikut hilang.
   * Versi turunan dialihkan ke induk kuesioner ini agar rantai versi tidak putus.
   */
  async deleteQuestionnaire(user: AuthUser, id: bigint, meta: RequestMeta) {
    await this.assertEditor(user);
    const q = await this.prisma.questionnaire.findUnique({ where: { id }, include: { _count: { select: { tracerPeriods: true, questions: true } } } });
    if (!q) throw notFound('Kuesioner');
    if (q.isLocked) throw locked();
    if (q._count.tracerPeriods > 0) {
      throw new AppException('CONFLICT', `Kuesioner ini dipakai ${q._count.tracerPeriods} periode tracer. Hapus atau ganti kuesioner di periode tersebut lebih dulu.`, HttpStatus.CONFLICT);
    }
    if (await this.prisma.tracerAnswer.count({ where: { question: { questionnaireId: id } } })) {
      throw new AppException('CONFLICT', 'Kuesioner ini sudah punya jawaban alumni dan tidak bisa dihapus.', HttpStatus.CONFLICT);
    }
    await this.prisma.$transaction([
      this.prisma.questionnaire.updateMany({ where: { parentId: id }, data: { parentId: q.parentId } }),
      this.prisma.questionnaire.delete({ where: { id } }),
    ]);
    await this.audit.log({ userId: user.id, action: 'questionnaire.delete', subjectType: 'questionnaire', subjectId: id, oldValues: { title: q.title, version: q.version, questions: q._count.questions }, meta });
  }

  /** Versi baru menyalin seluruh pohon; id kondisi dipetakan ulang ke pertanyaan salinan. */
  async duplicate(user: AuthUser, id: bigint, meta: RequestMeta) {
    await this.assertEditor(user);
    const source = await this.get(id);
    const latest = await this.prisma.questionnaire.findFirst({ where: { OR: [{ id }, { parentId: id }, { title: source.title }] }, orderBy: { version: 'desc' } });
    const copy = await this.prisma.$transaction(async (tx) => {
      const q = await tx.questionnaire.create({
        data: { title: source.title, type: source.type, version: (latest?.version ?? source.version) + 1, parentId: source.id, createdById: user.id },
      });
      const idMap = new Map<bigint, bigint>();
      for (const s of source.sections) {
        const section = await tx.questionnaireSection.create({ data: { questionnaireId: q.id, title: s.title, description: s.description, sortOrder: s.sortOrder } });
        for (const question of s.questions) {
          const created = await tx.question.create({
            data: {
              questionnaireId: q.id,
              sectionId: section.id,
              code: question.code,
              type: question.type,
              text: question.text,
              helpText: question.helpText,
              isRequired: question.isRequired,
              validation: question.validation ?? undefined,
              mapsTo: question.mapsTo,
              sortOrder: question.sortOrder,
              options: { create: question.options.map((o) => ({ label: o.label, value: o.value, sortOrder: o.sortOrder })) },
            },
          });
          idMap.set(question.id, created.id);
        }
      }
      for (const question of source.sections.flatMap((s) => s.questions)) {
        for (const c of question.conditions) {
          await tx.questionCondition.create({
            data: {
              questionId: idMap.get(c.questionId)!,
              dependsOnQuestionId: idMap.get(c.dependsOnQuestionId)!,
              operator: c.operator,
              value: c.value ?? undefined,
              groupNo: c.groupNo,
            },
          });
        }
      }
      return q;
    });
    await this.audit.log({ userId: user.id, action: 'questionnaire.duplicate', subjectType: 'questionnaire', subjectId: copy.id, oldValues: { from: id.toString() }, meta });
    return this.get(copy.id);
  }

  async addSection(user: AuthUser, questionnaireId: bigint, title: string, description?: string) {
    await this.assertEditor(user);
    await this.editable(questionnaireId);
    const count = await this.prisma.questionnaireSection.count({ where: { questionnaireId } });
    return this.prisma.questionnaireSection.create({ data: { questionnaireId, title, description, sortOrder: count } });
  }

  async updateSection(user: AuthUser, id: bigint, title: string, description?: string | null) {
    await this.assertEditor(user);
    const s = await this.prisma.questionnaireSection.findUnique({ where: { id } });
    if (!s) throw notFound('Bagian');
    await this.editable(s.questionnaireId);
    return this.prisma.questionnaireSection.update({ where: { id }, data: { title, description } });
  }

  async deleteSection(user: AuthUser, id: bigint) {
    await this.assertEditor(user);
    const s = await this.prisma.questionnaireSection.findUnique({ where: { id } });
    if (!s) throw notFound('Bagian');
    await this.editable(s.questionnaireId);
    await this.prisma.questionnaireSection.delete({ where: { id } });
  }

  private validateQuestion(input: QuestionInput) {
    const bad = (m: string) => new AppException('VALIDATION_FAILED', m, HttpStatus.UNPROCESSABLE_ENTITY);
    if (CHOICE.includes(input.type) && (!input.options || input.options.length < 2)) throw bad('Pertanyaan pilihan butuh minimal dua opsi.');
    if (input.options && new Set(input.options.map((o) => o.value)).size !== input.options.length) throw bad('Nilai ekspor setiap opsi harus berbeda.');
    if (input.mapsTo && !(MAPS_TO as readonly string[]).includes(input.mapsTo)) throw bad('Pemetaan ke riwayat karier tidak dikenal.');
    if (input.type === 'scale' && (input.validation?.min === undefined || input.validation?.max === undefined)) throw bad('Skala butuh nilai minimum dan maksimum.');
  }

  async addQuestion(user: AuthUser, sectionId: bigint, input: QuestionInput) {
    await this.assertEditor(user);
    const s = await this.prisma.questionnaireSection.findUnique({ where: { id: sectionId } });
    if (!s) throw notFound('Bagian');
    await this.editable(s.questionnaireId);
    this.validateQuestion(input);
    const count = await this.prisma.question.count({ where: { sectionId } });
    const { options, ...fields } = input;
    return this.prisma.question.create({
      data: {
        ...fields,
        code: fields.code || null,
        validation: fields.validation ?? undefined,
        questionnaireId: s.questionnaireId,
        sectionId,
        sortOrder: count,
        options: CHOICE.includes(input.type) ? { create: (options ?? []).map((o, i) => ({ ...o, sortOrder: i })) } : undefined,
      },
      include: { options: true, conditions: true },
    });
  }

  async updateQuestion(user: AuthUser, id: bigint, input: QuestionInput) {
    await this.assertEditor(user);
    const q = await this.prisma.question.findUnique({ where: { id } });
    if (!q) throw notFound('Pertanyaan');
    await this.editable(q.questionnaireId);
    this.validateQuestion(input);
    const { options, ...fields } = input;
    return this.prisma.$transaction(async (tx) => {
      await tx.questionOption.deleteMany({ where: { questionId: id } });
      return tx.question.update({
        where: { id },
        data: {
          ...fields,
          code: fields.code || null,
          validation: fields.validation ?? undefined,
          options: CHOICE.includes(input.type) ? { create: (options ?? []).map((o, i) => ({ ...o, sortOrder: i })) } : undefined,
        },
        include: { options: true, conditions: true },
      });
    });
  }

  async deleteQuestion(user: AuthUser, id: bigint) {
    await this.assertEditor(user);
    const q = await this.prisma.question.findUnique({ where: { id } });
    if (!q) throw notFound('Pertanyaan');
    await this.editable(q.questionnaireId);
    await this.prisma.question.delete({ where: { id } });
  }

  /** Mengganti seluruh aturan tampil satu pertanyaan. Sumber harus pertanyaan lain di kuesioner yang sama dan tidak boleh melingkar. */
  async setConditions(user: AuthUser, questionId: bigint, conditions: ConditionInput[]) {
    await this.assertEditor(user);
    const q = await this.prisma.question.findUnique({ where: { id: questionId } });
    if (!q) throw notFound('Pertanyaan');
    await this.editable(q.questionnaireId);
    const all = await this.prisma.question.findMany({ where: { questionnaireId: q.questionnaireId }, include: { conditions: true } });
    const ids = new Set(all.map((x) => x.id));
    for (const c of conditions) {
      if (c.dependsOnQuestionId === questionId || !ids.has(c.dependsOnQuestionId)) {
        throw new AppException('VALIDATION_FAILED', 'Kondisi harus merujuk ke pertanyaan lain di kuesioner yang sama.', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }
    // Cegah siklus: telusuri dependensi dari sumber, tidak boleh kembali ke pertanyaan ini.
    const deps = new Map(all.map((x) => [x.id, x.id === questionId ? conditions.map((c) => c.dependsOnQuestionId) : x.conditions.map((c) => c.dependsOnQuestionId)]));
    const stack = [...(deps.get(questionId) ?? [])];
    const seen = new Set<bigint>();
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === questionId) throw new AppException('VALIDATION_FAILED', 'Kondisi membentuk lingkaran ketergantungan.', HttpStatus.UNPROCESSABLE_ENTITY);
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(deps.get(cur) ?? []));
    }
    await this.prisma.$transaction([
      this.prisma.questionCondition.deleteMany({ where: { questionId } }),
      this.prisma.questionCondition.createMany({
        data: conditions.map((c) => ({ questionId, dependsOnQuestionId: c.dependsOnQuestionId, operator: c.operator, value: (c.value ?? undefined) as Prisma.InputJsonValue, groupNo: c.groupNo ?? 1 })),
      }),
    ]);
    return this.prisma.questionCondition.findMany({ where: { questionId } });
  }

  async reorder(user: AuthUser, questionnaireId: bigint, sections: { id: bigint; questionIds: bigint[] }[]) {
    await this.assertEditor(user);
    await this.editable(questionnaireId);
    await this.prisma.$transaction(
      sections.flatMap((s, i) => [
        this.prisma.questionnaireSection.updateMany({ where: { id: s.id, questionnaireId }, data: { sortOrder: i } }),
        ...s.questionIds.map((qid, j) => this.prisma.question.updateMany({ where: { id: qid, questionnaireId }, data: { sectionId: s.id, sortOrder: j } })),
      ]),
    );
    return this.get(questionnaireId);
  }

  // ------------------------------------------------------------ periode

  private validatePeriod(p: Partial<PeriodInput>) {
    const bad = (m: string) => new AppException('VALIDATION_FAILED', m, HttpStatus.UNPROCESSABLE_ENTITY);
    if (p.startsAt && p.endsAt && p.endsAt <= p.startsAt) throw bad('Tanggal selesai harus setelah tanggal mulai.');
    if (p.graduationYearFrom && p.graduationYearTo && p.graduationYearTo < p.graduationYearFrom) throw bad('Rentang tahun lulus terbalik.');
  }

  async createPeriod(user: AuthUser, input: PeriodInput, meta: RequestMeta) {
    await this.assertEditor(user);
    this.validatePeriod(input);
    const q = await this.prisma.questionnaire.findUnique({ where: { id: input.questionnaireId }, include: { _count: { select: { questions: true } } } });
    if (!q) throw notFound('Kuesioner');
    const { studyProgramIds = [], autoReminderDays, ...fields } = input;
    const period = await this.prisma.tracerPeriod.create({
      data: {
        ...fields,
        autoReminderDays: autoReminderDays ?? undefined,
        createdById: user.id,
        studyPrograms: { create: studyProgramIds.map((studyProgramId) => ({ studyProgramId })) },
      },
    });
    await this.audit.log({ userId: user.id, action: 'tracer_period.create', subjectType: 'tracer_period', subjectId: period.id, meta });
    return period;
  }

  /**
   * Draf bebas diubah. Periode aktif/ditutup: nama, jadwal pengisian (mulai & selesai, boleh dipersingkat),
   * dan pengingat bisa diubah; kuesioner, angkatan, jurusan target, dan status wajib terkunci karena
   * daftar responden sudah dibuat dari isian itu.
   */
  async updatePeriod(user: AuthUser, id: bigint, input: Partial<PeriodInput>, meta: RequestMeta) {
    await this.assertEditor(user);
    const period = await this.prisma.tracerPeriod.findUnique({ where: { id } });
    if (!period) throw notFound('Periode tracer');
    this.validatePeriod({ startsAt: input.startsAt ?? period.startsAt, endsAt: input.endsAt ?? period.endsAt, graduationYearFrom: input.graduationYearFrom ?? period.graduationYearFrom, graduationYearTo: input.graduationYearTo ?? period.graduationYearTo });
    if (period.status !== 'draft') {
      const editable = ['name', 'startsAt', 'endsAt', 'autoReminderDays', 'graduationYearFrom', 'graduationYearTo'];
      const disallowed = Object.keys(input).filter((k) => !editable.includes(k) && input[k as keyof PeriodInput] !== undefined);
      if (disallowed.length) {
        throw new AppException(
          'VALIDATION_FAILED',
          'Periode yang sudah diaktifkan hanya bisa diubah nama, angkatan lulusan, jadwal pengisian, dan pengingatnya. Kuesioner, jurusan target, dan status wajib terkunci.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }
    const yearFrom = input.graduationYearFrom ?? period.graduationYearFrom;
    const yearTo = input.graduationYearTo ?? period.graduationYearTo;
    const yearsChanged = yearFrom !== period.graduationYearFrom || yearTo !== period.graduationYearTo;
    const syncTargets = period.status !== 'draft' && yearsChanged;
    const targetSync = { added: 0, removed: 0, kept: 0 };
    const { studyProgramIds, autoReminderDays, ...fields } = input;
    // Status mengikuti jadwal baru: selesai di masa depan membuka kembali periode yang ditutup (C2 jalur gagal),
    // selesai yang sudah lewat menutup periode aktif.
    const now = new Date();
    const endsAt = input.endsAt ?? period.endsAt;
    const reopen = period.status === 'closed' && !!input.endsAt && endsAt > now;
    const autoClose = period.status === 'active' && endsAt <= now;
    await this.prisma.$transaction(async (tx) => {
      await tx.tracerPeriod.update({
        where: { id },
        data: {
          ...fields,
          ...(autoReminderDays !== undefined ? { autoReminderDays } : {}),
          ...(reopen ? { status: 'active' } : autoClose ? { status: 'closed' } : {}),
        },
      });
      if (studyProgramIds && period.status === 'draft') {
        await tx.tracerPeriodStudyProgram.deleteMany({ where: { tracerPeriodId: id } });
        await tx.tracerPeriodStudyProgram.createMany({ data: studyProgramIds.map((studyProgramId) => ({ tracerPeriodId: id, studyProgramId })) });
      }
      if (syncTargets) {
        // Angkatan berubah pada periode yang sudah berjalan: daftar responden disesuaikan.
        const programIds = (await tx.tracerPeriodStudyProgram.findMany({ where: { tracerPeriodId: id }, select: { studyProgramId: true } })).map((p) => p.studyProgramId);
        const programFilter = programIds.length ? { studyProgramId: { in: programIds } } : {};
        const targets = await tx.alumni.findMany({
          where: { deletedAt: null, graduationYear: { gte: yearFrom, lte: yearTo }, ...programFilter },
          select: { id: true },
        });
        targetSync.added = (await tx.tracerResponse.createMany({ data: targets.map((t) => ({ tracerPeriodId: id, alumniId: t.id })), skipDuplicates: true })).count;
        // Di luar rentang baru: respons yang belum disentuh dibuang; yang sudah diisi tetap disimpan agar jawaban tidak hilang.
        const outside = { tracerPeriodId: id, alumni: { OR: [{ graduationYear: { lt: yearFrom } }, { graduationYear: { gt: yearTo } }] } };
        targetSync.removed = (await tx.tracerResponse.deleteMany({ where: { ...outside, status: 'belum_mengisi', startedAt: null, answers: { none: {} } } })).count;
        targetSync.kept = await tx.tracerResponse.count({ where: outside });
      }
    });
    await this.audit.log({
      userId: user.id,
      action: 'tracer_period.update',
      subjectType: 'tracer_period',
      subjectId: id,
      oldValues: { name: period.name, startsAt: period.startsAt.toISOString(), endsAt: period.endsAt.toISOString(), status: period.status, graduationYears: `${period.graduationYearFrom}-${period.graduationYearTo}` },
      newValues: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.startsAt ? { startsAt: input.startsAt.toISOString() } : {}),
        ...(input.endsAt ? { endsAt: input.endsAt.toISOString() } : {}),
        ...(yearsChanged ? { graduationYears: `${yearFrom}-${yearTo}` } : {}),
        ...(syncTargets ? { respondents: targetSync } : {}),
        reopened: reopen,
        closed: autoClose,
      },
      meta,
    });
    const updated = await this.prisma.tracerPeriod.findUniqueOrThrow({ where: { id }, include: { studyPrograms: true } });
    return { ...updated, respondents: syncTargets ? targetSync : null };
  }

  async deletePeriod(user: AuthUser, id: bigint) {
    await this.assertEditor(user);
    const period = await this.prisma.tracerPeriod.findUnique({ where: { id } });
    if (!period) throw notFound('Periode tracer');
    if (period.status !== 'draft') throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya periode draf yang bisa dihapus.', HttpStatus.CONFLICT);
    await this.prisma.tracerPeriod.delete({ where: { id } });
  }
}
