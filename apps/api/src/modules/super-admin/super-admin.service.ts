import { HttpStatus, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { Prisma } from '@prisma/client';
import type { AdminScopeLevel, Channel, StudyProgramLevel } from '@prisma/client';
import { AppException, notFound } from '../../common/app-exception';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { normalizeSkillName } from '../../common/skills';
import { randomToken, sha256 } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MessagingService } from '../messaging/messaging.service';
import { SettingsService } from '../settings/settings.service';

export interface ScopeInput {
  scopeLevel: AdminScopeLevel;
  studyProgramId?: bigint;
  departmentId?: bigint;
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

  // ---- jurusan (menaungi satu atau lebih prodi)

  departments() {
    return this.prisma.department.findMany({
      include: {
        studyPrograms: { where: { deletedAt: null }, select: { id: true, name: true, level: true, isActive: true }, orderBy: [{ level: 'asc' }, { name: 'asc' }] },
        _count: { select: { adminScopes: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async saveDepartment(actor: AuthUser, id: bigint | null, data: { name: string; code?: string | null; isActive?: boolean }, meta: RequestMeta) {
    const name = data.name.trim().replace(/\s+/g, ' ');
    const code = data.code?.trim() || null;
    const sameName = await this.prisma.department.findFirst({ where: { name, ...(id ? { NOT: { id } } : {}) } });
    if (sameName) throw new AppException('CONFLICT', `Jurusan ${sameName.name} sudah ada.`, HttpStatus.CONFLICT);
    if (code) {
      const sameCode = await this.prisma.department.findFirst({ where: { code, ...(id ? { NOT: { id } } : {}) } });
      if (sameCode) throw new AppException('CONFLICT', `Kode ${code} sudah dipakai jurusan ${sameCode.name}.`, HttpStatus.CONFLICT);
    }
    if (id && !(await this.prisma.department.findUnique({ where: { id } }))) throw notFound('Jurusan');
    const saved = id
      ? await this.prisma.department.update({ where: { id }, data: { name, code, ...(data.isActive !== undefined ? { isActive: data.isActive } : {}) } })
      : await this.prisma.department.create({ data: { name, code } });
    await this.audit.log({ userId: actor.id, action: id ? 'department.update' : 'department.create', subjectType: 'department', subjectId: saved.id, newValues: { name, code, isActive: saved.isActive }, meta });
    return saved;
  }

  /** Jurusan hanya bisa dihapus bila sudah tidak menaungi prodi dan tidak dipakai cakupan admin. */
  async removeDepartment(actor: AuthUser, id: bigint, meta: RequestMeta) {
    const d = await this.prisma.department.findUnique({
      where: { id },
      include: { _count: { select: { adminScopes: true } }, studyPrograms: { where: { deletedAt: null }, select: { id: true } } },
    });
    if (!d) throw notFound('Jurusan');
    const usage = [d.studyPrograms.length && `${d.studyPrograms.length} prodi`, d._count.adminScopes && `${d._count.adminScopes} cakupan admin`].filter(Boolean);
    if (usage.length) {
      throw new AppException('CONFLICT', `Jurusan ${d.name} masih menaungi/dipakai ${usage.join(' dan ')}. Pindahkan prodinya dan ubah cakupan admin dulu.`, HttpStatus.CONFLICT);
    }
    await this.prisma.department.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'department.delete', subjectType: 'department', subjectId: id, oldValues: { name: d.name }, meta });
    return { ok: true };
  }

  // ---- program studi

  studyPrograms() {
    return this.prisma.studyProgram.findMany({
      where: { deletedAt: null },
      include: {
        department: { select: { id: true, name: true } },
        _count: { select: { alumni: true, jobPostings: true, adminScopes: true, tracerPeriods: true } },
      },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
    });
  }

  /**
   * Prodi wajib berada di bawah satu jurusan. Kode milik prodi yang pernah dihapus dipulihkan,
   * bukan ditolak sebagai kode ganda.
   */
  async saveStudyProgram(
    actor: AuthUser,
    id: bigint | null,
    data: { pddiktiCode: string; name: string; level: StudyProgramLevel; departmentId: bigint; isActive?: boolean },
    meta: RequestMeta,
  ) {
    const department = await this.prisma.department.findUnique({ where: { id: data.departmentId } });
    if (!department) throw bad('Pilih jurusan yang menaungi prodi ini. Tambahkan jurusannya dulu bila belum ada.');
    const taken = await this.prisma.studyProgram.findUnique({ where: { pddiktiCode: data.pddiktiCode } });
    if (taken && taken.id !== id && !taken.deletedAt) {
      throw new AppException('CONFLICT', `Kode ${data.pddiktiCode} sudah dipakai prodi ${taken.level} ${taken.name}.`, HttpStatus.CONFLICT);
    }
    let saved;
    if (id) {
      const current = await this.prisma.studyProgram.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw notFound('Program studi');
      if (taken && taken.id !== id) throw new AppException('CONFLICT', `Kode ${data.pddiktiCode} pernah dipakai prodi yang sudah dihapus. Tambahkan sebagai prodi baru untuk memulihkannya.`, HttpStatus.CONFLICT);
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
      newValues: { pddiktiCode: saved.pddiktiCode, name: saved.name, level: saved.level, isActive: saved.isActive, departmentId: saved.departmentId?.toString() ?? null },
      meta,
    });
    return saved;
  }

  /** Hanya prodi yang belum dipakai yang bisa dihapus; yang sudah dipakai cukup dinonaktifkan. */
  async removeStudyProgram(actor: AuthUser, id: bigint, meta: RequestMeta) {
    const program = await this.prisma.studyProgram.findFirst({ where: { id, deletedAt: null } });
    if (!program) throw notFound('Program studi');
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
        `Prodi ${program.level} ${program.name} masih dipakai ${usage.join(', ')}. Nonaktifkan saja supaya tidak bisa dipilih lagi; datanya tetap tersimpan.`,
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
    const upper = normalizeSkillName(name);
    return id ? this.prisma.skill.update({ where: { id }, data: { name: upper } }) : this.prisma.skill.create({ data: { name: upper } });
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
        adminScopes: {
          include: {
            studyProgram: { select: { name: true, level: true } },
            department: { select: { name: true, studyPrograms: { where: { deletedAt: null }, select: { name: true, level: true } } } },
          },
        },
      },
      orderBy: { name: 'asc' },
    }).then((rows) => rows.map(({ twoFactorSecret, ...r }) => ({ ...r, twoFactorConfigured: !!twoFactorSecret })));
  }

  /** Cakupan jurusan hanya untuk jurusan yang sudah menaungi minimal satu prodi, supaya admin tidak tanpa data. */
  private async validateScopes(scopes: ScopeInput[]) {
    if (!scopes.length) throw bad('Pilih minimal satu cakupan.');
    for (const s of scopes) {
      if (s.scopeLevel === 'prodi' && !s.studyProgramId) throw bad('Cakupan program studi butuh prodi.');
      if (s.scopeLevel === 'jurusan') {
        if (!s.departmentId) throw bad('Cakupan jurusan butuh jurusan.');
        const d = await this.prisma.department.findUnique({
          where: { id: s.departmentId },
          include: { _count: { select: { studyPrograms: { where: { deletedAt: null } } } } },
        });
        if (!d) throw bad('Jurusan tidak ditemukan.');
        if (!d._count.studyPrograms) throw bad(`Jurusan ${d.name} belum menaungi prodi. Tambahkan prodinya di menu Jurusan dulu.`);
      }
    }
  }

  private scopeRows(userId: bigint, scopes: ScopeInput[]) {
    return scopes.map((s) => ({
      userId,
      scopeLevel: s.scopeLevel,
      studyProgramId: s.scopeLevel === 'prodi' ? (s.studyProgramId ?? null) : null,
      departmentId: s.scopeLevel === 'jurusan' ? (s.departmentId ?? null) : null,
    }));
  }

  /**
   * Tambah admin tracer (cakupan universitas, jurusan, atau prodi).
   * - Tanpa `password`: tautan aktivasi dikirim ke email; admin mengatur sandinya sendiri.
   * - Dengan `password` (verifikasi manual): akun langsung aktif dengan sandi sementara yang wajib diganti
   *   saat pertama masuk; tidak ada email aktivasi. Dipakai bila email kampus belum bisa menerima pesan.
   */
  async createAdmin(actor: AuthUser, input: { name: string; email: string; scopes: ScopeInput[]; password?: string }, meta: RequestMeta) {
    await this.validateScopes(input.scopes);
    const email = input.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new AppException('CONFLICT', 'Email sudah dipakai akun lain.', HttpStatus.CONFLICT);
    if (input.password) {
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(input.password)) throw bad('Kata sandi minimal 8 karakter dan memuat huruf serta angka.');
      const hash = await argon2.hash(input.password);
      const now = new Date();
      const user = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { name: input.name, email, role: 'admin_tracer', status: 'active', password: hash, mustChangePassword: true, emailVerifiedAt: now },
        });
        await tx.adminScope.createMany({ data: this.scopeRows(user.id, input.scopes) });
        return user;
      });
      await this.audit.log({
        userId: actor.id,
        action: 'admin.create',
        subjectType: 'user',
        subjectId: user.id,
        newValues: { email, scopes: input.scopes.map((s) => s.scopeLevel), manualVerification: true },
        meta,
      });
      return { ...user, password: undefined, manualVerification: true };
    }
    const token = randomToken();
    const user = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name: input.name, email, role: 'admin_tracer', status: 'pending_activation' } });
      await tx.adminScope.createMany({ data: this.scopeRows(user.id, input.scopes) });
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
    await this.validateScopes(scopes);
    const user = await this.prisma.user.findFirst({ where: { id: userId, role: 'admin_tracer' }, include: { adminScopes: true } });
    if (!user) throw notFound('Admin tracer');
    await this.prisma.$transaction([
      this.prisma.adminScope.deleteMany({ where: { userId } }),
      this.prisma.adminScope.createMany({ data: this.scopeRows(userId, scopes) }),
    ]);
    await this.audit.log({
      userId: actor.id,
      action: 'admin.scopes',
      subjectType: 'user',
      subjectId: userId,
      oldValues: user.adminScopes.map((s) => ({ level: s.scopeLevel, prodi: s.studyProgramId?.toString() ?? null, jurusan: s.departmentId?.toString() ?? null })),
      newValues: scopes.map((s) => ({ level: s.scopeLevel, prodi: s.studyProgramId?.toString() ?? null, jurusan: s.departmentId?.toString() ?? null })),
      meta,
    });
    return { ok: true };
  }

  private async managedAccount(actor: AuthUser, userId: bigint, selfMessage: string) {
    if (userId === actor.id) throw bad(selfMessage);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: { in: ['admin_tracer', 'super_admin'] }, deletedAt: null },
      include: { adminScopes: true },
    });
    if (!user) throw notFound('Akun admin');
    return user;
  }

  /**
   * Super admin menetapkan sandi baru untuk akun admin (mis. lupa sandi tanpa akses email).
   * Sandi bersifat sementara: wajib diganti saat masuk. Semua sesi & tautan aktivasi/reset lama dicabut.
   */
  async setAdminPassword(actor: AuthUser, userId: bigint, password: string, meta: RequestMeta) {
    const user = await this.managedAccount(actor, userId, 'Ganti sandi akun Anda sendiri lewat menu Keamanan akun.');
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)) throw bad('Kata sandi minimal 8 karakter dan memuat huruf serta angka.');
    const hash = await argon2.hash(password);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          password: hash,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
          // Akun yang belum sempat aktivasi langsung aktif; akun yang disuspend tetap disuspend.
          ...(user.status === 'pending_activation' ? { status: 'active' as const } : {}),
        },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.accountActivation.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
    ]);
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({ userId: actor.id, action: 'admin.password_set', subjectType: 'user', subjectId: userId, newValues: { email: user.email, mustChangePassword: true }, meta });
    return { ok: true, mustChangePassword: true, suspended: user.status === 'suspended' };
  }

  /**
   * Hapus akun admin (soft delete): akun tidak bisa masuk lagi, cakupannya dihapus, dan email dibebaskan
   * agar bisa dipakai akun baru. Jejak di log audit tetap merujuk ke id akun ini.
   */
  async removeAdmin(actor: AuthUser, userId: bigint, meta: RequestMeta) {
    const user = await this.managedAccount(actor, userId, 'Anda tidak bisa menghapus akun sendiri.');
    if (user.role === 'super_admin') {
      const others = await this.prisma.user.count({ where: { role: 'super_admin', deletedAt: null, status: 'active', NOT: { id: userId } } });
      if (!others) throw bad('Harus tersisa minimal satu super admin aktif.');
    }
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.adminScope.deleteMany({ where: { userId } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.accountActivation.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } }),
      this.prisma.user.update({ where: { id: userId }, data: { deletedAt: now, status: 'suspended', email: null, password: null } }),
    ]);
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({
      userId: actor.id,
      action: 'admin.delete',
      subjectType: 'user',
      subjectId: userId,
      oldValues: {
        name: user.name,
        email: user.email,
        role: user.role,
        scopes: user.adminScopes.map((s) => ({ level: s.scopeLevel, prodi: s.studyProgramId?.toString() ?? null, jurusan: s.departmentId?.toString() ?? null })),
      },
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
    // site.* punya halaman sendiri (Kontak & akreditasi) dengan validasi; jangan disunting sebagai JSON mentah di sini.
    return this.prisma.setting.findMany({ where: { AND: [{ NOT: { key: { startsWith: 'scheduler.' } } }, { NOT: { key: { startsWith: 'site.' } } }] }, orderBy: { key: 'asc' } });
  }

  async saveSetting(actor: AuthUser, key: string, value: Prisma.InputJsonValue, meta: RequestMeta) {
    if (key.startsWith('site.')) throw bad('Kontak person dan akreditasi diatur di menu Kontak & akreditasi.');
    const old = await this.prisma.setting.findUnique({ where: { key } });
    const row = await this.prisma.setting.upsert({ where: { key }, create: { key, value, updatedById: actor.id }, update: { value, updatedById: actor.id } });
    await this.audit.log({ userId: actor.id, action: 'settings.update', subjectType: 'setting', oldValues: { key, value: (old?.value ?? null) as Prisma.InputJsonValue }, newValues: { key, value }, meta });
    return row;
  }

  /** Hanya template email; pengiriman WhatsApp sudah dihapus. */
  templates() {
    return this.prisma.messageTemplate.findMany({ where: { channel: 'email' }, orderBy: [{ code: 'asc' }, { channel: 'asc' }] });
  }

  saveTemplate(code: string, channel: Channel, data: { subject?: string | null; body: string; isActive: boolean }) {
    if (channel !== 'email') throw bad('Hanya template email yang bisa diubah.');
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
