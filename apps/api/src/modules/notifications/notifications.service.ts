import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RealtimeService } from '../../infra/realtime';
import { PrismaService } from '../../prisma/prisma.service';
import { MessagingService } from '../messaging/messaging.service';

type Tx = Prisma.TransactionClient | PrismaService;

export interface NotificationInput {
  type: string;
  title: string;
  body?: string;
  data?: Prisma.InputJsonValue;
  /** Selain in-app, kirim juga lewat channel ini (tabel notifikasi di spec bagian H). */
  channels?: ('email' | 'whatsapp')[];
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly messaging: MessagingService,
  ) {}

  async notify(userIds: bigint[], input: NotificationInput, tx: Tx = this.prisma) {
    if (!userIds.length) return { count: 0 };
    const { channels, ...fields } = input;
    const result = await tx.notification.createMany({ data: userIds.map((userId) => ({ userId, ...fields })) });
    userIds.forEach((id) => this.realtime.toUser(id, 'notification:new', { type: input.type, title: input.title }));

    if (channels?.length) {
      const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, phone: true } });
      const url = typeof input.data === 'object' && input.data && 'url' in input.data ? String((input.data as { url?: string }).url ?? '') : '';
      for (const u of users) {
        for (const channel of channels) {
          await this.messaging.send(
            {
              userId: u.id,
              channel,
              purpose: 'notification',
              recipient: channel === 'email' ? u.email : u.phone,
              templateCode: 'notification',
              vars: { nama: u.name, judul: input.title, isi: input.body ?? '', tautan: url ? `${process.env.WEB_URL ?? ''}${url}` : '' },
            },
            tx,
          );
        }
      }
    }
    return result;
  }

  /**
   * Notifikasi in-app ke semua alumni berakun aktif, opsional hanya prodi tertentu.
   * Sengaja tanpa email/WA: pengumuman massal tidak boleh membanjiri kanal berbayar (aturan reminder 1x/24 jam).
   */
  async notifyAlumni(input: Omit<NotificationInput, 'channels'>, opts: { studyProgramIds?: bigint[] } = {}) {
    const rows = await this.prisma.alumni.findMany({
      where: {
        deletedAt: null,
        userId: { not: null },
        user: { status: 'active', deletedAt: null },
        ...(opts.studyProgramIds ? { studyProgramId: { in: opts.studyProgramIds } } : {}),
      },
      select: { userId: true },
    });
    const ids = rows.map((r) => r.userId!);
    let count = 0;
    for (let i = 0; i < ids.length; i += 1000) count += (await this.notify(ids.slice(i, i + 1000), input)).count;
    return { count };
  }

  async list(userId: bigint) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  }

  readAll(userId: bigint) {
    return this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }
}
