import { HttpStatus, Injectable } from '@nestjs/common';
import type { ActivityType, CareerSource, EmploymentType, FieldRelevance, Prisma } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import { PrismaService } from '../../prisma/prisma.service';
import { provinceKey } from '../../common/region';
import { SettingsService } from '../settings/settings.service';
import { calculateIku } from './iku-calculator';

type Tx = Prisma.TransactionClient;

export interface CareerInput {
  activityType: ActivityType;
  employmentType?: EmploymentType | null;
  organizationName?: string | null;
  position?: string | null;
  salaryRangeId?: bigint | null;
  salaryAmount?: bigint | null;
  fieldRelevance?: FieldRelevance | null;
  province?: string | null;
  startDate: Date;
  endDate?: Date | null;
  source?: CareerSource;
  tracerResponseId?: bigint | null;
  jobApplicationId?: bigint | null;
}

const DAY_MS = 86_400_000;

@Injectable()
export class CareerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  list(alumniId: bigint) {
    return this.prisma.careerEntry.findMany({
      where: { alumniId, deletedAt: null },
      include: { salaryRange: true },
      orderBy: { startDate: 'desc' },
    });
  }

  /** Riwayat tidak pernah ditimpa: entri baru = baris baru, entri current lama ditutup. */
  async addEntry(alumniId: bigint, input: CareerInput, tx?: Tx) {
    const run = async (db: Tx) => {
      const current = await db.careerEntry.findFirst({ where: { alumniId, isCurrent: true, deletedAt: null } });
      const data = {
        alumniId,
        activityType: input.activityType,
        employmentType: input.employmentType ?? null,
        organizationName: input.organizationName ?? null,
        position: input.position ?? null,
        salaryRangeId: input.salaryRangeId ?? null,
        salaryAmount: input.salaryAmount ?? null,
        fieldRelevance: input.fieldRelevance ?? null,
        province: input.province ?? null,
        startDate: input.startDate,
        source: input.source ?? 'manual',
        tracerResponseId: input.tracerResponseId ?? null,
        jobApplicationId: input.jobApplicationId ?? null,
      };

      let created;
      if (!current || input.startDate >= current.startDate) {
        if (current) {
          await db.careerEntry.update({
            where: { id: current.id },
            data: {
              isCurrent: false,
              currentMarker: null,
              endDate: current.endDate ?? new Date(input.startDate.getTime() - DAY_MS),
            },
          });
        }
        created = await db.careerEntry.create({
          data: { ...data, endDate: input.endDate ?? null, isCurrent: true, currentMarker: alumniId },
        });
      } else {
        // Riwayat lama yang terlupa: tidak menggeser entri current.
        if (!input.endDate) {
          throw new AppException(
            'VALIDATION_FAILED',
            'Entri yang dimulai sebelum pekerjaan saat ini wajib punya tanggal selesai.',
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }
        created = await db.careerEntry.create({ data: { ...data, endDate: input.endDate, isCurrent: false } });
      }
      await this.recalculateIku(alumniId, db);
      return created;
    };
    return tx ? run(tx) : this.prisma.$transaction(run);
  }

  /** Dipakai submit ulang kuesioner setelah dibuka ulang: perbarui entri dari respons yang sama. */
  async upsertFromQuestionnaire(alumniId: bigint, tracerResponseId: bigint, input: CareerInput, tx: Tx) {
    const existing = await tx.careerEntry.findFirst({ where: { alumniId, tracerResponseId, deletedAt: null } });
    if (!existing) return this.addEntry(alumniId, { ...input, source: 'questionnaire', tracerResponseId }, tx);
    const { source: _s, tracerResponseId: _t, jobApplicationId: _j, ...fields } = input;
    const updated = await tx.careerEntry.update({ where: { id: existing.id }, data: fields });
    await this.recalculateIku(alumniId, tx);
    return updated;
  }

  async softDelete(alumniId: bigint, entryId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.careerEntry.findFirst({ where: { id: entryId, alumniId, deletedAt: null } });
      if (!entry) throw notFound('Entri karir');
      await tx.careerEntry.update({
        where: { id: entry.id },
        data: { deletedAt: new Date(), isCurrent: false, currentMarker: null },
      });
      if (entry.isCurrent) {
        const previous = await tx.careerEntry.findFirst({
          where: { alumniId, deletedAt: null },
          orderBy: { startDate: 'desc' },
        });
        if (previous) {
          await tx.careerEntry.update({ where: { id: previous.id }, data: { isCurrent: true, currentMarker: alumniId } });
        }
      }
      await this.recalculateIku(alumniId, tx);
    });
  }

  async recalculateIku(alumniId: bigint, db: Tx) {
    const alumni = await db.alumni.findUniqueOrThrow({ where: { id: alumniId }, select: { graduationDate: true } });
    const entries = await db.careerEntry.findMany({
      where: { alumniId, deletedAt: null },
      include: { salaryRange: { select: { minAmount: true, maxAmount: true } } },
    });

    const [waitingMonthsMax, umpMultiplier, requireSalaryThreshold, campusProvince] = await Promise.all([
      this.settings.get('iku.waiting_months_max', 6),
      this.settings.get('iku.ump_multiplier', 1.2),
      this.settings.get('iku.require_salary_threshold', true),
      this.settings.get<string | null>('institution.province', null),
    ]);

    const current = entries.find((e) => e.isCurrent);
    let ump: number | null = null;
    const province = current?.province || campusProvince;
    if (current && province) {
      const key = provinceKey(province);
      const wages = await db.regionalMinimumWage.findMany({ where: { year: { lte: current.startDate.getUTCFullYear() } }, orderBy: { year: 'desc' } });
      const wage = wages.find((w) => provinceKey(w.province) === key);
      ump = wage ? Number(wage.amount) : null;
    }

    const result = calculateIku(alumni.graduationDate, entries, ump, {
      waitingMonthsMax: Number(waitingMonthsMax),
      umpMultiplier: Number(umpMultiplier),
      requireSalaryThreshold: Boolean(requireSalaryThreshold),
    });

    await db.alumniIkuSnapshot.upsert({
      where: { alumniId },
      create: { alumniId, ...result, calculatedAt: new Date() },
      update: { ...result, calculatedAt: new Date() },
    });
  }
}
