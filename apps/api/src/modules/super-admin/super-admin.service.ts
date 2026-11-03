import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AdminScopeLevel, Channel, StudyProgramLevel } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { randomToken, sha256 } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MessagingService } from '../messaging/messaging.service';
import { SettingsService } from '../settings/settings.service';

export interface ScopeInput {
  scopeLevel: AdminScopeLevel;
  studyProgramId?: bigint;
}

const bad = (m: string) => new AppException('VALIDATION_FAILED', m, HttpStatus.UNPROCESSABLE_ENTITY);

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly messaging: MessagingService,
    private readonly settings: SettingsService,
  ) {}

  // ------------------------------------------------------------ master

  studyPrograms() {
    return this.prisma.studyProgram.findMany({
      where: { deletedAt: null },
      include: { _count: { select: { alumni: true, jobPostings: true, adminScopes: true, tracerPeriods: true } } },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });
  }

  /** Jurusan = program studi. Kode milik jurusan yang pernah dihapus dipulihkan, bukan ditolak sebagai kode ganda. */
  async saveStudyProgram(
    actor: AuthUser,
    id: bigint | null,
    data: { pddiktiCode: string; name: string; level: StudyProgramLevel; isActive?: boolean },
    meta: RequestMeta,
  ) {
    const taken = await this.prisma.studyProgram.findUnique({ where: { pddiktiCode: data.pddiktiCode } });
    if (taken && taken.id !== id && !taken.deletedAt) {
      throw new AppException('CONFLICT', `Kode ${data.pddiktiCode} sudah dipakai jurusan ${taken.level} ${taken.name}.`, HttpStatus.CONFLICT);
    }
    let saved;
    if (id) {
      const current = await this.prisma.studyProgram.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw notFound('Jurusan');
      if (taken && taken.id !== id) throw new AppException('CONFLICT', `Kode ${data.pddiktiCode} pernah dipakai jurusan yang sudah dihapus. Tambahkan sebagai jurusan baru untuk memulihkannya.`, HttpStatus.CONFLICT);
      saved = await this.prisma.studyProgram.update({ where: { id }, data });
    } else if (taken?.deletedAt) {
      saved = await this.prisma.studyProgram.update({ where: { id: taken.id }, data: { ...data, isActive: true, deletedAt: null } });
    } else {
      saved = await this.prisma.studyProgram.create({ data });
    }
    await this.audit.log({
      userId: actor.id,
      action: id ? 'study_program.update' : taken?.deletedAt ? 'study_program.restore' : 'study_program.create',
      subjectType: 'study_program',
      subjectId: saved.id,
      newValues: { pddiktiCode: saved.pddiktiCode, name: saved.name, level: saved.level, isActive: saved.isActive },
      meta,
    });
    return saved;
  }

  /** Hanya jurusan yang belum dipakai yang bisa dihapus; yang sudah dipakai cukup dinonaktifkan. */
  async removeStudyProgram(actor: AuthUser, id: bigint, meta: RequestMeta) {
    const program = await this.prisma.studyProgram.findFirst({ where: { id, deletedAt: null } });
    if (!program) throw notFound('Jurusan');
    const [alumni, jobs, scopes, periods] = await Promise.all([
      this.prisma.alumni.count({ where: { studyProgramId: id } }),
      this.prisma.jobPostingStudyProgram.count({ where: { studyProgramId: id } }),
      this.prisma.adminScope.count({ where: { studyProgramId: id } }),
      this.prisma.tracerPeriodStudyProgram.count({ where: { studyProgramId: id } }),
    ]);
    const usage = [alumni && `${alumni} alumni`, jobs && `${jobs} lowongan`, scopes && `${scopes} cakupan admin`, periods && `${periods} periode tracer`].filter(Boolean);
    if (usage.length) {
      throw new AppException(
        'CONFLICT',
        `Jurusan ${program.level} ${program.name} masih dipakai ${usage.join(', ')}. Nonaktifkan saja supaya tidak bisa dipilih lagi; datanya tetap tersimpan.`,
        HttpStatus.CONFLICT,
        { alumni, jobs, scopes, periods },
      );
    }
    await this.prisma.studyProgram.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } });
    await this.audit.log({ userId: actor.id, action: 'study_program.delete', subjectType: 'study_program', subjectId: id, oldValues: { pddiktiCode: program.pddiktiCode, name: program.name, level: program.level }, meta });
    return { ok: true };
  }

  skills() {
    return this.prisma.skill.findMany({ include: { _count: { select: { alumni: true } } }, orderBy: { name: 'asc' } });
  }

  saveSkill(id: bigint | null, name: string) {
    return id ? this.prisma.skill.update({ where: { id }, data: { name } }) : this.prisma.skill.create({ data: { name } });
  }

  async removeSkill(id: bigint) {
    await this.prisma.skill.delete({ where: { id } });
  }

  salaryRanges() {
    return this.prisma.salaryRange.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  saveSalaryRange(id: bigint | null, data: { label: string; minAmount: bigint; maxAmount: bigint | null; kemdiktiCode?: string | null; sortOrder: number }) {
    if (data.maxAmount !== null && data.maxAmount < data.minAmount) throw bad('Batas atas lebih kecil dari batas bawah.');
    return id ? this.prisma.salaryRange.update({ where: { id }, data }) : this.prisma.salaryRange.create({ data });
  }

  async removeSalaryRange(id: bigint) {
    const used = await this.prisma.careerEntry.count({ where: { salaryRangeId: id } });
    if (used) throw new AppException('CONFLICT', 'Rentang ini sudah dipakai riwayat karier dan tidak bisa dihapus.', HttpStatus.CONFLICT);
    await this.prisma.salaryRange.delete({ where: { id } });
  }

  minimumWages() {
    return this.prisma.regionalMinimumWage.findMany({ orderBy: [{ year: 'desc' }, { province: 'asc' }] });
  }

  saveMinimumWage(data: { province: string; year: number; amount: bigint }) {
    return this.prisma.regionalMinimumWage.upsert({ where: { province_year: { province: data.province, year: data.year } }, create: data, update: { amount: data.amount } });
  }

  async removeMinimumWage(id: bigint) {
    await this.prisma.regionalMinimumWage.delete({ where: { id } });
  }

  // ------------------------------------------------------------ admin tracer (A2)

  admins() {
    return this.prisma.user.findMany({
      where: { role: { in: ['admin_tracer', 'super_admin'] }, deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        lastLoginAt: true,
        twoFactorSecret: true,
        adminScopes: { include: { studyProgram: { select: { name: true, level: true } } } },
      },
      orderBy: { name: 'asc' },
    }).then((rows) => rows.map(({ twoFactorSecret, ...r }) => ({ ...r, twoFactorConfigured: !!twoFactorSecret })));
  }

  private validateScopes(scopes: ScopeInput[]) {
    if (!scopes.length) throw bad('Pilih minimal satu cakupan.');
    for (const s of scopes) {
      if (s.scopeLevel === 'prodi' && !s.studyProgramId) throw bad('Cakupan jurusan butuh jurusan.');
    }
  }

  async createAdmin(actor: AuthUser, input: { name: string; email: string; scopes: ScopeInput[] }, meta: RequestMeta) {
    this.validateScopes(input.scopes);
    const email = input.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new AppException('CONFLICT', 'Email sudah dipakai akun lain.', HttpStatus.CONFLICT);
    const token = randomToken();
    const user = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name: input.name, email, role: 'admin_tracer', status: 'pending_activation' } });
      await tx.adminScope.createMany({ data: input.scopes.map((s) => ({ userId: user.id, scopeLevel: s.scopeLevel, studyProgramId: s.studyProgramId ?? null })) });
      const days = Number(await this.settings.get('auth.activation_ttl_days', 7));
      await tx.accountActivation.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + days * 86_400_000) } });
      await this.messaging.send(
        { userId: user.id, channel: 'email', purpose: 'activation', recipient: email, templateCode: 'activation', vars: { nama: user.name, tautan: `${process.env.WEB_URL ?? ''}/aktivasi/${token}` } },
        tx,
      );
      return user;
    });
    await this.audit.log({ userId: actor.id, action: 'admin.create', subjectType: 'user', subjectId: user.id, newValues: { email, scopes: input.scopes.map((s) => s.scopeLevel) }, meta });
    return user;
  }

  async setScopes(actor: AuthUser, userId: bigint, scopes: ScopeInput[], meta: RequestMeta) {
    this.validateScopes(scopes);
    const user = await this.prisma.user.findFirst({ where: { id: userId, role: 'admin_tracer' }, include: { adminScopes: true } });
    if (!user) throw notFound('Admin tracer');
    await this.prisma.$transaction([
      this.prisma.adminScope.deleteMany({ where: { userId } }),
      this.prisma.adminScope.createMany({ data: scopes.map((s) => ({ userId, scopeLevel: s.scopeLevel, studyProgramId: s.studyProgramId ?? null })) }),
    ]);
    await this.audit.log({
      userId: actor.id,
      action: 'admin.scopes',
      subjectType: 'user',
      subjectId: userId,
      oldValues: user.adminScopes.map((s) => ({ level: s.scopeLevel, prodi: s.studyProgramId?.toString() ?? null })),
      newValues: scopes.map((s) => ({ level: s.scopeLevel, prodi: s.studyProgramId?.toString() ?? null })),
      meta,
    });
    return { ok: true };
  }

  /** Suspend mencabut semua sesi; guard menolak access token yang tersisa. */
  async setStatus(actor: AuthUser, userId: bigint, suspend: boolean, meta: RequestMeta) {
    if (userId === actor.id) throw bad('Anda tidak bisa men-suspend akun sendiri.');
    const user = await this.prisma.user.findFirst({ where: { id: userId, role: { in: ['admin_tracer', 'alumni', 'employer'] } } });
    if (!user) throw notFound('Pengguna');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { status: suspend ? 'suspended' : user.password ? 'active' : 'pending_activation' } }),
      ...(suspend ? [this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })] : []),
    ]);
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({ userId: actor.id, action: suspend ? 'user.suspend' : 'user.restore', subjectType: 'user', subjectId: userId, meta });
    return { ok: true };
  }

  // ------------------------------------------------------------ settings & template

  settingsList() {
    return this.prisma.setting.findMany({ where: { NOT: { key: { startsWith: 'scheduler.' } } }, orderBy: { key: 'asc' } });
  }

  async saveSetting(actor: AuthUser, key: string, value: Prisma.InputJsonValue, meta: RequestMeta) {
    const old = await this.prisma.setting.findUnique({ where: { key } });
    const row = await this.prisma.setting.upsert({ where: { key }, create: { key, value, updatedById: actor.id }, update: { value, updatedById: actor.id } });
    await this.audit.log({ userId: actor.id, action: 'settings.update', subjectType: 'setting', oldValues: { key, value: (old?.value ?? null) as Prisma.InputJsonValue }, newValues: { key, value }, meta });
    return row;
  }

  templates() {
    return this.prisma.messageTemplate.findMany({ orderBy: [{ code: 'asc' }, { channel: 'asc' }] });
  }

  saveTemplate(code: string, channel: Channel, data: { subject?: string | null; body: string; isActive: boolean }) {
    return this.prisma.messageTemplate.upsert({ where: { code_channel: { code, channel } }, create: { code, channel, ...data }, update: data });
  }

  // ------------------------------------------------------------ audit & dasbor (G1)

  async auditLogs(f: { action?: string; userId?: bigint; page?: number }) {
    const where: Prisma.AuditLogWhereInput = { action: f.action ? { startsWith: f.action } : undefined, userId: f.userId };
    const page = Math.max(1, f.page ?? 1);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, include: { user: { select: { name: true, role: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * 50, take: 50 }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize: 50 };
  }

  async dashboard() {
    const period = await this.prisma.tracerPeriod.findFirst({ where: { status: 'active' }, orderBy: { startsAt: 'desc' } });
    const perProgram = period
      ? await this.prisma.$queryRaw<{ name: string; total: bigint; selesai: unknown; iku1: unknown }[]>(Prisma.sql`
          SELECT CONCAT(p.level, ' ', p.name) AS name, COUNT(*) AS total, SUM(r.status = 'selesai') AS selesai, SUM(r.status = 'selesai' AND s.counts_for_iku1 = 1) AS iku1
          FROM tracer_responses r
          JOIN alumni a ON a.id = r.alumni_id AND a.deleted_at IS NULL
          JOIN study_programs p ON p.id = a.study_program_id
          LEFT JOIN alumni_iku_snapshots s ON s.alumni_id = a.id
          WHERE r.tracer_period_id = ${period.id}
          GROUP BY p.id, p.level, p.name ORDER BY p.level, p.name`)
      : [];
    const since = new Date(Date.now() - 7 * 86_400_000);
    const [companies, pendingCompanies, jobs, applications, hired, failedMessages, failedExports] = await Promise.all([
      this.prisma.company.count({ where: { status: 'approved', deletedAt: null } }),
      this.prisma.company.count({ where: { status: 'pending', deletedAt: null } }),
      this.prisma.jobPosting.count({ where: { status: 'published', deletedAt: null } }),
      this.prisma.jobApplication.count(),
      this.prisma.jobApplication.count({ where: { status: 'hired' } }),
      this.prisma.outboundMessage.count({ where: { status: 'failed', createdAt: { gte: since } } }),
      this.prisma.exportJob.count({ where: { status: 'failed', createdAt: { gte: since } } }),
    ]);
    const n = (v: unknown) => Number(v ?? 0);
    return {
      period: period ? { id: period.id, name: period.name } : null,
      perProgram: perProgram.map((r) => ({ name: r.name, total: n(r.total), selesai: n(r.selesai), iku1: n(r.iku1) })),
      recruitment: { companies, pendingCompanies, jobs, applications, hired },
      health: { failedMessages, failedExports },
    };
  }

  failedMessages() {
    return this.prisma.outboundMessage.findMany({
      where: { status: 'failed' },
      select: { id: true, channel: true, purpose: true, recipient: true, errorMessage: true, createdAt: true, user: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
