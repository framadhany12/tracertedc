import { HttpStatus, Injectable } from '@nestjs/common';
import type { Channel, TracerStatus } from '@prisma/client';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { scopedStudyProgramIds } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MessagingService } from '../messaging/messaging.service';
import { SettingsService } from '../settings/settings.service';

export interface CampaignInput {
  targetStatuses: TracerStatus[];
  channels: Channel[];
  studyProgramId?: bigint;
}

const DAY_MS = 86_400_000;
const dateId = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Alumni yang sudah diingatkan di channel yang sama dalam 24 jam dilewati (aturan bisnis 11). */
  async run(periodId: bigint, input: CampaignInput, sentBy: AuthUser | null, meta?: RequestMeta) {
    if (input.targetStatuses.includes('selesai')) {
      throw new AppException('VALIDATION_FAILED', 'Pengingat hanya untuk yang belum selesai.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const period = await this.prisma.tracerPeriod.findUnique({ where: { id: periodId } });
    if (!period) throw notFound('Periode tracer');
    if (period.status !== 'active') throw new AppException('PERIOD_CLOSED', 'Pengingat hanya untuk periode yang sedang aktif.', HttpStatus.CONFLICT);

    const scope = sentBy ? await scopedStudyProgramIds(this.prisma, sentBy) : null;
    if (input.studyProgramId && scope && !scope.includes(input.studyProgramId)) throw forbidden();
    const responses = await this.prisma.tracerResponse.findMany({
      where: {
        tracerPeriodId: periodId,
        status: { in: input.targetStatuses },
        alumni: { deletedAt: null, studyProgramId: input.studyProgramId ?? (scope ? { in: scope } : undefined) },
      },
      include: { alumni: { include: { user: { select: { id: true, status: true } } } } },
    });

    const campaign = await this.prisma.reminderCampaign.create({
      data: {
        tracerPeriodId: periodId,
        sentById: sentBy?.id ?? null,
        channels: input.channels,
        targetStatuses: input.targetStatuses,
        filters: input.studyProgramId ? { studyProgramId: input.studyProgramId.toString() } : undefined,
        targetCount: responses.length,
      },
    });

    const limitPerDay = Number(await this.settings.get('reminder.max_per_24h', 1));
    const since = new Date(Date.now() - DAY_MS);
    const web = process.env.WEB_URL ?? 'http://localhost:5173';
    let queued = 0;
    let skipped = 0;
    for (const r of responses) {
      let sentAny = false;
      for (const channel of input.channels) {
        const recipient = channel === 'email' ? r.alumni.email : r.alumni.phone;
        if (!recipient) {
          skipped++;
          continue;
        }
        const recent = await this.prisma.outboundMessage.count({
          where: { recipient, channel, purpose: 'tracer_reminder', createdAt: { gte: since }, status: { not: 'skipped' } },
        });
        if (recent >= limitPerDay) {
          skipped++;
          continue;
        }
        await this.messaging.send({
          userId: r.alumni.userId,
          channel,
          purpose: 'tracer_reminder',
          recipient,
          templateCode: 'tracer_reminder',
          reminderCampaignId: campaign.id,
          vars: {
            nama: r.alumni.name,
            periode: period.name,
            batas: dateId.format(period.endsAt),
            // Alumni yang belum aktivasi diarahkan ke halaman masuk; tautan aktivasi dikirim terpisah lewat B3.
            tautan: r.alumni.user?.status === 'active' ? `${web}/tracer` : `${web}/lupa-sandi`,
          },
        });
        queued++;
        sentAny = true;
      }
      if (sentAny) await this.prisma.tracerResponse.update({ where: { id: r.id }, data: { lastRemindedAt: new Date() } });
    }

    await this.prisma.reminderCampaign.update({ where: { id: campaign.id }, data: { queuedCount: queued, skippedCount: skipped } });
    if (sentBy) {
      await this.audit.log({ userId: sentBy.id, action: 'tracer.reminder', subjectType: 'reminder_campaign', subjectId: campaign.id, newValues: { targets: responses.length, queued, skipped }, meta });
    }
    return { id: campaign.id, targetCount: responses.length, queuedCount: queued, skippedCount: skipped };
  }

  async history(user: AuthUser, periodId: bigint) {
    const campaigns = await this.prisma.reminderCampaign.findMany({
      where: { tracerPeriodId: periodId },
      include: { sentBy: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const scope = await scopedStudyProgramIds(this.prisma, user);
    const visible = scope === null ? campaigns : campaigns.filter((c) => (c.filters as { studyProgramId?: string } | null)?.studyProgramId && scope.includes(BigInt((c.filters as { studyProgramId: string }).studyProgramId)));
    const stats = await this.prisma.outboundMessage.groupBy({
      by: ['reminderCampaignId', 'status'],
      where: { reminderCampaignId: { in: visible.map((c) => c.id) } },
      _count: { _all: true },
    });
    return visible.map((c) => ({
      ...c,
      delivery: Object.fromEntries(stats.filter((s) => s.reminderCampaignId === c.id).map((s) => [s.status, s._count._all])),
    }));
  }

  /** Reminder otomatis H+n dari mulai, atau H-n sebelum tutup (nilai negatif). */
  async runAutomatic(today = new Date()) {
    const periods = await this.prisma.tracerPeriod.findMany({ where: { status: 'active', autoReminderDays: { not: undefined } } });
    const day = (d: Date) => Math.floor(d.getTime() / DAY_MS);
    let campaigns = 0;
    for (const p of periods) {
      const offsets = (p.autoReminderDays as number[] | null) ?? [];
      const due = offsets.some((o) => (o >= 0 ? day(today) - day(p.startsAt) === o : day(p.endsAt) - day(today) === -o));
      if (!due) continue;
      await this.run(p.id, { targetStatuses: ['belum_mengisi', 'sedang_mengisi'], channels: ['email', 'whatsapp'] }, null);
      campaigns++;
    }
    return campaigns ? { campaigns } : null;
  }
}
