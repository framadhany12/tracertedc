import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Channel, OutboundPurpose, Prisma } from '@prisma/client';
import { appendFile, mkdir } from 'fs/promises';
import { createTransport, Transporter } from 'nodemailer';
import { resolve } from 'path';
import { QueueService } from '../../infra/queue.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Tx = Prisma.TransactionClient | PrismaService;

export interface SendInput {
  userId?: bigint | null;
  channel: Channel;
  purpose: OutboundPurpose;
  recipient: string | null | undefined;
  templateCode: string;
  vars: Record<string, string>;
  reminderCampaignId?: bigint;
}

interface DeliveryJob {
  outboundId: string;
  subject: string | null;
  body: string;
}

const render = (text: string, vars: Record<string, string>) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? '');

/**
 * Semua email lewat sini: tercatat di outbound_messages, dikirim lewat antrean.
 * Pengiriman WhatsApp sudah dihapus; permintaan kanal selain email diabaikan (tidak dicatat, tidak dikirim).
 */
@Injectable()
export class MessagingService implements OnModuleInit {
  private readonly logger = new Logger('Messaging');
  private mailer?: Transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly config: ConfigService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit() {
    const host = this.config.get('SMTP_HOST');
    if (host) {
      this.mailer = createTransport({
        host,
        port: Number(this.config.get('SMTP_PORT', 587)),
        secure: this.config.get('SMTP_SECURE') === 'true',
        auth: this.config.get('SMTP_USER') ? { user: this.config.get('SMTP_USER'), pass: this.config.get('SMTP_PASS') } : undefined,
      });
    }
    this.queue.register('mail', (_name, data) => this.deliver(data));
  }

  /** Penerima kosong dicatat sebagai skipped agar terlihat di dasbor. Kanal selain email → null. */
  async send(input: SendInput, tx: Tx = this.prisma) {
    if (input.channel !== 'email') return null;
    const template = await tx.messageTemplate.findUnique({ where: { code_channel: { code: input.templateCode, channel: input.channel } } });
    const recipient = input.recipient?.trim();
    const base = {
      userId: input.userId ?? null,
      channel: input.channel,
      purpose: input.purpose,
      templateId: template?.id,
      reminderCampaignId: input.reminderCampaignId,
    };
    if (!recipient || !template?.isActive) {
      return tx.outboundMessage.create({
        data: { ...base, recipient: recipient ?? '-', status: 'skipped', errorMessage: recipient ? 'Template tidak aktif' : 'Kontak kosong' },
      });
    }
    const vars = { aplikasi: String(await this.settings.get('institution.name', 'Tracer Study')), ...input.vars };
    const row = await tx.outboundMessage.create({ data: { ...base, recipient, status: 'queued' } });
    const job: DeliveryJob = {
      outboundId: row.id.toString(),
      subject: template.subject ? render(template.subject, vars) : null,
      body: render(template.body, vars),
    };
    await this.queue.add('mail', input.purpose, job);
    return row;
  }

  private async deliver(job: DeliveryJob) {
    const row = await this.prisma.outboundMessage.findUnique({ where: { id: BigInt(job.outboundId) } });
    // Baris dibuat di dalam transaksi pemanggil; bila belum commit, lempar agar antrean mencoba lagi.
    if (!row) throw new Error(`outbound ${job.outboundId} belum ada`);
    if (row.status !== 'queued') return;
    try {
      const providerMessageId = await this.sendEmail(row.recipient, job);
      await this.prisma.outboundMessage.update({
        where: { id: row.id },
        data: { status: 'sent', sentAt: new Date(), providerMessageId, errorMessage: null },
      });
    } catch (err) {
      await this.prisma.outboundMessage.update({
        where: { id: row.id },
        data: { status: 'failed', errorMessage: (err as Error).message.slice(0, 500) },
      });
      if (row.reminderCampaignId) {
        await this.prisma.reminderCampaign.update({ where: { id: row.reminderCampaignId }, data: { failedCount: { increment: 1 } } });
      }
    }
  }

  private async sendEmail(to: string, job: DeliveryJob) {
    if (!this.mailer) return this.devOutbox('email', to, job);
    const info = await this.mailer.sendMail({ from: this.config.get('SMTP_FROM', 'no-reply@localhost'), to, subject: job.subject ?? '', text: job.body });
    return info.messageId?.slice(0, 100) ?? null;
  }

  /** Tanpa SMTP: pesan ditulis ke storage/outbox.log agar alur aktivasi bisa diuji lokal. */
  private async devOutbox(channel: Channel, to: string, job: DeliveryJob) {
    const dir = resolve(this.config.get('STORAGE_DIR', 'storage'));
    await mkdir(dir, { recursive: true });
    await appendFile(`${dir}/outbox.log`, `${JSON.stringify({ at: new Date().toISOString(), channel, to, subject: job.subject, body: job.body })}\n`);
    this.logger.log(`[${channel}] → ${to}: ${job.subject ?? job.body.slice(0, 60)}`);
    return `dev-${job.outboundId}`;
  }

}
