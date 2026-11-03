import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { QueueService } from '../../infra/queue.service';
import { RealtimeService } from '../../infra/realtime';
import { DOCUMENT_MIME, StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MessagingService } from '../messaging/messaging.service';
import { NotificationsService } from '../notifications/notifications.service';

const UNREAD_EMAIL_DELAY_MS = 10 * 60_000;

interface Party {
  id: bigint;
  role: UserRole;
}

@Injectable()
export class ChatService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly queue: QueueService,
    private readonly messaging: MessagingService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.queue.register('notifications', async (name, data: { messageId: string }) => {
      if (name === 'chat-unread') await this.emailIfUnread(BigInt(data.messageId));
    });
  }

  /** Hak akses percakapan: alumni pemilik atau anggota perusahaan. */
  private async conversationFor(user: Party, conversationId: bigint) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        company: { select: { id: true, name: true, members: { select: { userId: true } } } },
        alumni: { select: { id: true, name: true, userId: true } },
        jobApplication: { select: { id: true, status: true, jobPosting: { select: { title: true } } } },
      },
    });
    if (!conv) throw notFound('Percakapan');
    const allowed =
      (user.role === 'alumni' && conv.alumni.userId === user.id) ||
      (user.role === 'employer' && conv.company.members.some((m) => m.userId === user.id));
    if (!allowed) throw forbidden();
    return conv;
  }

  async list(user: Party) {
    const where =
      user.role === 'alumni'
        ? { alumni: { userId: user.id } }
        : { company: { members: { some: { userId: user.id } } } };
    const conversations = await this.prisma.conversation.findMany({
      where,
      include: {
        company: { select: { name: true } },
        alumni: { select: { name: true } },
        jobApplication: { select: { status: true, jobPosting: { select: { title: true } } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, createdAt: true, senderUserId: true, attachmentPath: true } },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
    });
    const unread = await this.prisma.conversationMessage.groupBy({
      by: ['conversationId'],
      where: { conversationId: { in: conversations.map((c) => c.id) }, readAt: null, senderUserId: { not: user.id } },
      _count: { _all: true },
    });
    return conversations.map(({ messages, ...c }) => ({
      ...c,
      lastMessage: messages[0] ? { ...messages[0], attachmentPath: undefined, hasAttachment: !!messages[0].attachmentPath } : null,
      unread: unread.find((u) => u.conversationId === c.id)?._count._all ?? 0,
      readOnly: !!c.readOnlyAt && c.readOnlyAt <= new Date(),
    }));
  }

  /** Paginasi cursor mundur: `before` = id pesan tertua yang sudah dimuat. Membuka = menandai pesan lawan bicara terbaca. */
  async messages(user: Party, conversationId: bigint, before?: bigint) {
    const conv = await this.conversationFor(user, conversationId);
    const items = await this.prisma.conversationMessage.findMany({
      where: { conversationId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: 'desc' },
      take: 30,
      select: { id: true, body: true, senderUserId: true, readAt: true, createdAt: true, attachmentPath: true, sender: { select: { name: true } } },
    });
    const { count } = await this.prisma.conversationMessage.updateMany({
      where: { conversationId, senderUserId: { not: user.id }, readAt: null },
      data: { readAt: new Date() },
    });
    if (count) this.realtime.emit(this.otherRooms(conv, user), 'message:read', { conversationId: conversationId.toString() });
    return {
      conversation: {
        id: conv.id,
        company: { name: conv.company.name },
        alumni: { name: conv.alumni.name },
        job: conv.jobApplication?.jobPosting.title ?? null,
        readOnly: !!conv.readOnlyAt && conv.readOnlyAt <= new Date(),
        readOnlyAt: conv.readOnlyAt,
      },
      items: items.reverse().map(({ attachmentPath, ...m }) => ({ ...m, hasAttachment: !!attachmentPath })),
      hasMore: items.length === 30,
    };
  }

  private otherRooms(conv: { company: { id: bigint }; alumni: { userId: bigint | null } }, sender: Party) {
    return sender.role === 'alumni' ? [`company:${conv.company.id}`] : conv.alumni.userId ? [`user:${conv.alumni.userId}`] : [];
  }

  async send(user: Party, conversationId: bigint, body: string | undefined, file?: Express.Multer.File) {
    const conv = await this.conversationFor(user, conversationId);
    if (conv.readOnlyAt && conv.readOnlyAt <= new Date()) {
      throw new AppException('VALIDATION_FAILED', 'Percakapan ini sudah ditutup dan hanya bisa dibaca.', HttpStatus.CONFLICT);
    }
    const text = body?.trim();
    if (!text && !file) throw new AppException('VALIDATION_FAILED', 'Pesan kosong.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (text && text.length > 5000) throw new AppException('VALIDATION_FAILED', 'Pesan maksimal 5.000 karakter.', HttpStatus.UNPROCESSABLE_ENTITY);
    let attachmentPath: string | null = null;
    if (file) {
      this.storage.assertUpload(file, DOCUMENT_MIME);
      attachmentPath = await this.storage.save(`chat/${conversationId}`, file.originalname, file.buffer);
    }
    const message = await this.prisma.conversationMessage.create({
      data: { conversationId, senderUserId: user.id, body: text || null, attachmentPath },
      select: { id: true, body: true, senderUserId: true, readAt: true, createdAt: true, sender: { select: { name: true } } },
    });
    await this.prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt } });

    const payload = { conversationId: conversationId.toString(), message: { ...message, hasAttachment: !!attachmentPath } };
    this.realtime.emit(this.otherRooms(conv, user), 'message:new', payload);
    this.realtime.toUser(user.id, 'message:new', payload);
    // Email ringkasan bila pesan belum dibaca 10 menit.
    await this.queue.add('notifications', 'chat-unread', { messageId: message.id.toString() }, { delayMs: UNREAD_EMAIL_DELAY_MS, jobId: `chat-${message.id}` });
    return payload.message;
  }

  private async emailIfUnread(messageId: bigint) {
    const m = await this.prisma.conversationMessage.findUnique({
      where: { id: messageId },
      include: { sender: true, conversation: { include: { alumni: { include: { user: true } }, company: { include: { members: { include: { user: true } } } } } } },
    });
    if (!m || m.readAt) return;
    const recipients = m.sender.role === 'alumni' ? m.conversation.company.members.map((x) => x.user) : m.conversation.alumni.user ? [m.conversation.alumni.user] : [];
    for (const r of recipients) {
      await this.messaging.send({
        userId: r.id,
        channel: 'email',
        purpose: 'notification',
        recipient: r.email,
        templateCode: 'chat_unread',
        vars: { nama: r.name, pengirim: m.sender.name, tautan: `${process.env.WEB_URL ?? ''}/pesan` },
      });
    }
  }

  async attachmentUrl(user: Party, messageId: bigint) {
    const m = await this.prisma.conversationMessage.findUnique({ where: { id: messageId } });
    if (!m?.attachmentPath) throw notFound('Lampiran');
    await this.conversationFor(user, m.conversationId);
    return { url: this.storage.signedUrl(m.attachmentPath, `lampiran${m.attachmentPath.slice(m.attachmentPath.lastIndexOf('.'))}`) };
  }

  async report(user: Party, messageId: bigint, reason: string) {
    const m = await this.prisma.conversationMessage.findUnique({ where: { id: messageId } });
    if (!m) throw notFound('Pesan');
    await this.conversationFor(user, m.conversationId);
    if (m.senderUserId === user.id) throw new AppException('VALIDATION_FAILED', 'Anda tidak bisa melaporkan pesan sendiri.', HttpStatus.UNPROCESSABLE_ENTITY);
    const report = await this.prisma.messageReport.create({ data: { conversationMessageId: messageId, reportedById: user.id, reason } });
    const admins = await this.prisma.user.findMany({
      where: { status: 'active', OR: [{ role: 'super_admin' }, { role: 'admin_tracer', adminScopes: { some: { scopeLevel: 'universitas' } } }] },
      select: { id: true },
    });
    await this.notifications.notify(admins.map((a) => a.id), { type: 'message.reported', title: 'Ada pesan yang dilaporkan', body: reason, data: { url: '/admin/laporan-pesan' } });
    return report;
  }

  async reports(admin: AuthUser, status?: 'open' | 'reviewed' | 'actioned') {
    if (!(await isUniversityScope(this.prisma, admin))) throw forbidden();
    return this.prisma.messageReport.findMany({
      where: { status },
      include: {
        reportedBy: { select: { name: true, role: true } },
        reviewedBy: { select: { name: true } },
        message: { select: { id: true, body: true, createdAt: true, sender: { select: { name: true, role: true } }, conversation: { select: { id: true, company: { select: { name: true } }, alumni: { select: { name: true } } } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /** actioned = percakapan dibekukan (read-only seketika). */
  async resolve(admin: AuthUser, reportId: bigint, action: 'reviewed' | 'actioned', meta: RequestMeta) {
    if (!(await isUniversityScope(this.prisma, admin))) throw forbidden();
    const report = await this.prisma.messageReport.findUnique({ where: { id: reportId }, include: { message: true } });
    if (!report) throw notFound('Laporan');
    await this.prisma.$transaction(async (tx) => {
      await tx.messageReport.update({ where: { id: reportId }, data: { status: action, reviewedById: admin.id } });
      if (action === 'actioned') await tx.conversation.update({ where: { id: report.message.conversationId }, data: { readOnlyAt: new Date() } });
      await this.audit.log({ userId: admin.id, action: `message_report.${action}`, subjectType: 'message_report', subjectId: reportId, meta }, tx);
    });
    return { status: action };
  }
}
