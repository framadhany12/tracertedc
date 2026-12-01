import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser } from '../../common/decorators';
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
  channels?: 'email'[];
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
              recipient: u.email,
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

  /**
   * Hitungan badge per menu sidebar.
   * - `unreadByUrl`: notifikasi belum dibaca dikelompokkan per tautannya (klien memetakan ke menu dengan awalan path);
   *   hilang setelah menunya dibuka (readPath).
   * - `pending`: hal yang menunggu tindakan, dihitung langsung dari data; hilang hanya setelah dieksekusi.
   */
  async navCounts(user: AuthUser) {
    const unread = await this.prisma.notification.findMany({ where: { userId: user.id, readAt: null }, select: { data: true }, take: 500 });
    const unreadByUrl: Record<string, number> = {};
    for (const n of unread) {
      const url = typeof n.data === 'object' && n.data && 'url' in n.data ? String((n.data as { url?: unknown }).url ?? '') : '';
      if (url.startsWith('/')) unreadByUrl[url] = (unreadByUrl[url] ?? 0) + 1;
    }
    return { unreadByUrl, pending: await this.pendingCounts(user) };
  }

  private async pendingCounts(user: AuthUser): Promise<Record<string, number>> {
    const p = this.prisma;
    if (user.role === 'alumni') {
      const alumni = await p.alumni.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
      if (!alumni) return {};
      const [invitations, interviews, hiredUnrecorded] = await Promise.all([
        // Undangan yang belum dijawab untuk lowongan yang masih tayang.
        p.jobInvitation.count({ where: { alumniId: alumni.id, status: 'sent', jobPosting: { status: 'published', deletedAt: null } } }),
        // Jadwal wawancara yang menunggu konfirmasi alumni.
        p.interviewSchedule.count({ where: { status: 'proposed', jobApplication: { alumniId: alumni.id, status: 'interview' } } }),
        // Diterima kerja tetapi belum dicatat ke riwayat karier.
        p.jobApplication.count({ where: { alumniId: alumni.id, status: 'hired', careerEntries: { none: { deletedAt: null } } } }),
      ]);
      return { '/undangan': invitations, '/lamaran': interviews + hiredUnrecorded };
    }
    if (user.role === 'employer') {
      const member = await p.companyUser.findUnique({ where: { userId: user.id }, select: { companyId: true } });
      if (!member) return {};
      const [unreviewed, reschedule, declined] = await Promise.all([
        // Pelamar baru yang belum ditinjau.
        p.jobApplication.count({ where: { status: 'applied', jobPosting: { companyId: member.companyId, deletedAt: null } } }),
        // Alumni meminta jadwal wawancara diubah.
        p.interviewSchedule.count({ where: { status: 'reschedule_requested', jobApplication: { jobPosting: { companyId: member.companyId } } } }),
        // Pelamar tidak melanjutkan wawancara dan lamarannya belum ditutup perusahaan.
        p.interviewSchedule.count({ where: { status: 'declined', jobApplication: { status: 'interview', jobPosting: { companyId: member.companyId } } } }),
      ]);
      return { '/rekrutmen': unreviewed + reschedule + declined };
    }
    // Antrean verifikasi hanya milik admin universitas & super admin.
    if (!(await isUniversityScope(p, user))) return {};
    const [companies, jobs, cooperation, seminars, reports] = await Promise.all([
      p.company.count({ where: { status: 'pending', deletedAt: null } }),
      p.jobPosting.count({ where: { status: 'pending', deletedAt: null } }),
      p.cooperationRequest.count({ where: { status: { in: ['submitted', 'in_review'] } } }),
      p.seminar.count({ where: { status: 'pending' } }),
      p.messageReport.count({ where: { status: 'open' } }),
    ]);
    return { '/admin/perusahaan': companies, '/admin/lowongan': jobs, '/admin/kerja-sama': cooperation, '/admin/seminar': seminars, '/admin/laporan-pesan': reports };
  }

  /** Menu dibuka → notifikasi yang mengarah ke menu itu (path sama atau di bawahnya) dianggap dibaca. */
  async readPath(userId: bigint, path: string) {
    const unread = await this.prisma.notification.findMany({ where: { userId, readAt: null }, select: { id: true, data: true }, take: 500 });
    const ids = unread
      .filter((n) => {
        const url = typeof n.data === 'object' && n.data && 'url' in n.data ? String((n.data as { url?: unknown }).url ?? '') : '';
        const bare = url.split(/[?#]/)[0];
        return bare === path || bare.startsWith(`${path}/`);
      })
      .map((n) => n.id);
    if (!ids.length) return { count: 0 };
    return this.prisma.notification.updateMany({ where: { id: { in: ids } }, data: { readAt: new Date() } });
  }
}
