import { BigIntField } from '../../common/bigint-field';
import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsOptional } from 'class-validator';
import { notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

class SummaryQuery {
  @BigIntField() periodId: bigint;
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) studyProgramId?: bigint;
}

/** Semua agregasi di SQL dan menghormati scope admin; responden = respons berstatus selesai. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async summary(user: AuthUser, periodId: bigint, studyProgramId?: bigint) {
    const scope = await scopedStudyProgramIds(this.prisma, user);
    if (studyProgramId && scope && !scope.includes(studyProgramId)) throw notFound('Prodi');
    const ids = studyProgramId ? [studyProgramId] : scope;
    if (ids && !ids.length) return { respondents: 0, activity: [], relevance: [], salary: [], topEmployers: [] };
    const filter = ids ? Prisma.sql`AND a.study_program_id IN (${Prisma.join(ids)})` : Prisma.empty;
    const base = Prisma.sql`FROM tracer_responses r JOIN alumni a ON a.id = r.alumni_id AND a.deleted_at IS NULL
      LEFT JOIN alumni_iku_snapshots s ON s.alumni_id = a.id
      WHERE r.tracer_period_id = ${periodId} AND r.status = 'selesai' ${filter}`;

    const maxWait = Number(await this.settings.get('iku.waiting_months_max', 6));
    const [activity, relevance, salary, wait] = await Promise.all([
      this.prisma.$queryRaw<{ k: string | null; c: bigint }[]>(Prisma.sql`SELECT s.current_activity AS k, COUNT(*) AS c ${base} GROUP BY s.current_activity`),
      this.prisma.$queryRaw<{ k: string | null; c: bigint }[]>(Prisma.sql`SELECT s.field_relevance AS k, COUNT(*) AS c ${base} AND s.current_activity IN ('bekerja','wiraswasta') GROUP BY s.field_relevance`),
      this.prisma.$queryRaw<{ k: string | null; c: bigint }[]>(Prisma.sql`
        SELECT sr.label AS k, COUNT(*) AS c
        FROM tracer_responses r JOIN alumni a ON a.id = r.alumni_id AND a.deleted_at IS NULL
        LEFT JOIN alumni_iku_snapshots s ON s.alumni_id = a.id
        LEFT JOIN salary_ranges sr ON sr.id = s.salary_range_id
        WHERE r.tracer_period_id = ${periodId} AND r.status = 'selesai' AND s.current_activity IN ('bekerja','wiraswasta') ${filter}
        GROUP BY sr.label, sr.sort_order ORDER BY sr.sort_order`),
      this.prisma.$queryRaw<{ avg: unknown; within: unknown; known: bigint }[]>(Prisma.sql`SELECT AVG(s.waiting_months) AS avg, SUM(s.waiting_months <= ${maxWait}) AS within, COUNT(s.waiting_months) AS known ${base}`),
    ]);

    // Perekrut teratas = perusahaan di entri karier current responden (sumber apa pun), plus hasil rekrutmen portal.
    const topEmployers = await this.prisma.$queryRaw<{ k: string; c: bigint; viaPortal: unknown }[]>(Prisma.sql`
      SELECT ce.organization_name AS k, COUNT(*) AS c, SUM(ce.source = 'hired') AS viaPortal
      FROM tracer_responses r JOIN alumni a ON a.id = r.alumni_id AND a.deleted_at IS NULL
      JOIN career_entries ce ON ce.alumni_id = a.id AND ce.is_current = 1 AND ce.deleted_at IS NULL AND ce.activity_type = 'bekerja'
      WHERE r.tracer_period_id = ${periodId} AND r.status = 'selesai' ${filter} AND ce.organization_name IS NOT NULL
      GROUP BY ce.organization_name ORDER BY c DESC LIMIT 10`);

    const n = (v: unknown) => Number(v ?? 0);
    return {
      respondents: activity.reduce((t, r) => t + n(r.c), 0),
      activity: activity.map((r) => ({ key: r.k ?? 'belum_diketahui', count: n(r.c) })),
      relevance: relevance.map((r) => ({ key: r.k ?? 'tidak_diisi', count: n(r.c) })),
      salary: salary.map((r) => ({ key: r.k ?? 'Tidak diisi', count: n(r.c) })),
      waiting: { avgMonths: wait[0]?.avg === null ? null : Math.round(n(wait[0]?.avg) * 10) / 10, withinLimit: n(wait[0]?.within), limitMonths: maxWait, known: n(wait[0]?.known) },
      topEmployers: topEmployers.map((r) => ({ name: r.k, count: n(r.c), viaPortal: n(r.viaPortal) })),
    };
  }
}

@Controller('admin/reports')
@Roles('admin_tracer', 'super_admin')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: SummaryQuery) {
    return this.reports.summary(user, q.periodId, q.studyProgramId);
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
