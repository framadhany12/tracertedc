import { Injectable, OnModuleInit } from '@nestjs/common';
import { SchedulerService } from '../../infra/scheduler.service';
import { StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RemindersService } from '../tracer/reminders.service';

const DAY_MS = 86_400_000;
const today = () => new Date(new Date().toISOString().slice(0, 10));

/** Daftar job terjadwal (arsitektur-stack bagian 7). Eksekusi & penjadwalan ada di SchedulerService. */
@Injectable()
export class ScheduledJobs implements OnModuleInit {
  constructor(
    private readonly scheduler: SchedulerService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly reminders: RemindersService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit() {
    const s = this.scheduler;
    s.register({ name: 'close-ended-tracer-periods', when: 'every5m', run: () => this.closeEndedPeriods() });
    s.register({ name: 'close-expired-job-postings', when: 0, run: () => this.closeExpiredJobs() });
    s.register({ name: 'expire-activation-tokens', when: 0, run: () => this.expireActivations() });
    s.register({ name: 'expire-job-invitations', when: 0, run: () => this.expireInvitations() });
    s.register({ name: 'purge-unverified-employers', when: 1, run: () => this.purgeUnverifiedEmployers() });
    s.register({ name: 'purge-expired-refresh-tokens', when: 1, run: () => this.purgeRefreshTokens() });
    s.register({ name: 'purge-expired-exports', when: 1, run: () => this.purgeExports() });
    s.register({ name: 'dispatch-scheduled-reminders', when: 8, run: () => this.reminders.runAutomatic() });
    s.register({ name: 'remind-career-confirmation', when: 9, monthly: true, run: () => this.remindCareer() });
  }

  async closeEndedPeriods() {
    const { count } = await this.prisma.tracerPeriod.updateMany({ where: { status: 'active', endsAt: { lt: new Date() } }, data: { status: 'closed' } });
    return count ? { closed: count } : null;
  }

  async closeExpiredJobs() {
    const jobs = await this.prisma.jobPosting.findMany({ where: { status: 'published', deadline: { lt: today() } }, include: { company: { include: { members: true } } } });
    for (const j of jobs) {
      await this.prisma.jobPosting.update({ where: { id: j.id }, data: { status: 'closed', closedReason: 'deadline', closedAt: new Date() } });
      await this.notifications.notify(j.company.members.map((m) => m.userId), {
        type: 'job.closed',
        title: `Lowongan "${j.title}" ditutup otomatis`,
        body: 'Deadline sudah lewat. Perpanjang deadline lalu tayangkan lagi bila masih membuka posisi ini.',
        data: { url: `/rekrutmen/lowongan/${j.id}` },
      });
    }
    return jobs.length ? { closed: jobs.length } : null;
  }

  async expireActivations() {
    const { count } = await this.prisma.accountActivation.updateMany({ where: { usedAt: null, revokedAt: null, expiresAt: { lt: new Date() } }, data: { revokedAt: new Date() } });
    return count ? { revoked: count } : null;
  }

  async expireInvitations() {
    const { count } = await this.prisma.jobInvitation.updateMany({
      where: { status: 'sent', OR: [{ createdAt: { lt: new Date(Date.now() - 14 * DAY_MS) } }, { jobPosting: { status: 'closed' } }] },
      data: { status: 'expired' },
    });
    return count ? { expired: count } : null;
  }

  /** D1: email tidak diverifikasi dalam 7 hari → akun & perusahaan draf dihapus. */
  async purgeUnverifiedEmployers() {
    const stale = await this.prisma.user.findMany({
      where: { role: 'employer', emailVerifiedAt: null, createdAt: { lt: new Date(Date.now() - 7 * DAY_MS) }, companyMembership: { company: { status: 'draft' } } },
      include: { companyMembership: true },
    });
    for (const u of stale) {
      await this.prisma.$transaction([
        this.prisma.company.delete({ where: { id: u.companyMembership!.companyId } }),
        this.prisma.user.delete({ where: { id: u.id } }),
      ]);
    }
    return stale.length ? { purged: stale.length } : null;
  }

  async purgeRefreshTokens() {
    const { count } = await this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - DAY_MS) } } });
    return count ? { deleted: count } : null;
  }

  async purgeExports() {
    const expired = await this.prisma.exportJob.findMany({ where: { expiresAt: { lt: new Date() }, filePath: { not: null } } });
    for (const e of expired) {
      await this.storage.remove(e.filePath!);
      await this.prisma.exportJob.update({ where: { id: e.id }, data: { filePath: null } });
    }
    return expired.length ? { purged: expired.length } : null;
  }

  /** F2: tiap 6 bulan minta alumni memastikan pekerjaan saat ini masih sama. */
  async remindCareer() {
    const cutoff = new Date(Date.now() - 182 * DAY_MS);
    const stale = await this.prisma.careerEntry.findMany({
      where: { isCurrent: true, deletedAt: null, updatedAt: { lt: cutoff }, alumni: { user: { status: 'active', notifications: { none: { type: 'career.confirm', createdAt: { gte: cutoff } } } } } },
      select: { alumni: { select: { userId: true } } },
      take: 5000,
    });
    const userIds = stale.map((s) => s.alumni.userId).filter((id): id is bigint => !!id);
    await this.notifications.notify(userIds, {
      type: 'career.confirm',
      title: 'Apakah pekerjaan Anda masih sama?',
      body: 'Perbarui riwayat karier bila ada perubahan. Data ini dipakai kampus untuk laporan lulusan.',
      data: { url: '/karier' },
    });
    return userIds.length ? { reminded: userIds.length } : null;
  }
}
