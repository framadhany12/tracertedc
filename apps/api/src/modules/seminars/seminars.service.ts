import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma, SeminarMode, SeminarParticipantType, SeminarStatus } from '@prisma/client';
import ExcelJS from 'exceljs';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import type { AuthUser, RequestMeta } from '../../common/decorators';
import {
  canTransitionSeminar,
  companyCanEdit,
  DEFAULT_SEMINAR_DURATION_MS,
  registrationClosesAt,
  restoreTarget,
  seminarPhase,
} from '../../common/state-machines/seminar';
import { MAX_UPLOAD_BYTES, StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CompaniesService } from '../companies/companies.service';
import { NotificationsService } from '../notifications/notifications.service';

export type CompanyActor = { kind: 'company'; user: AuthUser; companyId: bigint };
/** Siapa yang mengelola seminar: admin kampus (semua seminar) atau perusahaan pengusul (miliknya saja). */
export type SeminarActorCtx = { kind: 'admin'; user: AuthUser } | CompanyActor;

/** Jumlah riwayat seminar terlaksana yang ditampilkan ke publik. */
const PAST_LIMIT = 24;

/** Seminar tayang yang belum selesai (selaras dengan seminarEndsAt). */
const notEndedWhere = (now: Date): Prisma.SeminarWhereInput => ({
  OR: [{ endsAt: { gt: now } }, { endsAt: null, startsAt: { gt: new Date(now.getTime() - DEFAULT_SEMINAR_DURATION_MS) } }],
});
const endedWhere = (now: Date): Prisma.SeminarWhereInput => ({
  OR: [{ endsAt: { lte: now } }, { endsAt: null, startsAt: { lte: new Date(now.getTime() - DEFAULT_SEMINAR_DURATION_MS) } }],
});

/** Format flyer yang diterima; dicek dari isi berkas, bukan dari mimetype kiriman browser. */
const FLYER_TYPES = [
  { ext: '.jpg', mime: 'image/jpeg', test: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: '.png', mime: 'image/png', test: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: '.webp', mime: 'image/webp', test: (b: Buffer) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
] as const;

export const flyerMime = (path: string) => FLYER_TYPES.find((t) => path.endsWith(t.ext))?.mime ?? 'application/octet-stream';

const participantLabel: Record<SeminarParticipantType, string> = {
  alumni: 'Alumni Politeknik TEDC',
  mahasiswa: 'Mahasiswa',
  umum: 'Umum',
  perusahaan: 'Perwakilan perusahaan',
};
const modeLabel: Record<SeminarMode, string> = { offline: 'Luring', online: 'Daring', hybrid: 'Hybrid' };

export interface SeminarInput {
  title: string;
  description: string;
  speaker?: string | null;
  startsAt: Date;
  endsAt?: Date | null;
  mode: SeminarMode;
  location?: string | null;
  meetingUrl?: string | null;
  quota?: number | null;
  registrationDeadline?: Date | null;
}

export interface RegistrationInput {
  name: string;
  email: string;
  phone?: string;
  institution?: string;
  participantType: SeminarParticipantType;
}

/** Kolom yang aman untuk publik: tanpa tautan ruang daring dan tanpa data pembuat. */
const publicSelect = {
  id: true,
  title: true,
  description: true,
  speaker: true,
  startsAt: true,
  endsAt: true,
  mode: true,
  location: true,
  quota: true,
  registrationDeadline: true,
  status: true,
  flyerPath: true,
  updatedAt: true,
  /** Penyelenggara bila seminar diusulkan perusahaan mitra. */
  company: { select: { name: true } },
} satisfies Prisma.SeminarSelect;


@Injectable()
export class SeminarsService {
  private readonly logger = new Logger('Seminars');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly companies: CompaniesService,
  ) {}

  /** URL flyer publik; ?v= memecah cache browser saat flyer diganti. Path storage tidak pernah dikirim ke klien. */
  private withFlyer<T extends { id: bigint; flyerPath: string | null; updatedAt: Date }>({ flyerPath, ...s }: T) {
    return { ...s, flyerUrl: flyerPath ? `/api/v1/public/seminars/${s.id}/flyer?v=${s.updatedAt.getTime()}` : null };
  }

  // ------------------------------------------------------------ publik

  /**
   * Seminar mendatang/berlangsung (terdekat dulu) disusul riwayat yang sudah terlaksana (terbaru dulu).
   * Riwayat tetap publik sebagai bukti kegiatan kampus; klien membedakannya lewat `phase`.
   */
  async listPublic() {
    const now = new Date();
    const select = { ...publicSelect, _count: { select: { registrations: true } } } satisfies Prisma.SeminarSelect;
    const base = { status: 'published' as const, deletedAt: null };
    const [upcoming, past] = await Promise.all([
      this.prisma.seminar.findMany({ where: { ...base, ...notEndedWhere(now) }, select, orderBy: { startsAt: 'asc' }, take: 50 }),
      this.prisma.seminar.findMany({ where: { ...base, ...endedWhere(now) }, select, orderBy: { startsAt: 'desc' }, take: PAST_LIMIT }),
    ]);
    return [...upcoming, ...past].map(({ _count, ...s }) => this.withFlyer(this.withAvailability(s, _count.registrations, now)));
  }

  /** Flyer publik hanya untuk seminar tayang; draf dan usulan yang belum disetujui tidak bocor lewat tebakan id. */
  async flyer(id: bigint) {
    const s = await this.prisma.seminar.findFirst({ where: { id, deletedAt: null, status: 'published' }, select: { flyerPath: true } });
    if (!s?.flyerPath) throw notFound('Flyer');
    return { path: s.flyerPath, mime: flyerMime(s.flyerPath) };
  }

  private withAvailability<
    T extends { quota: number | null; startsAt: Date; endsAt: Date | null; registrationDeadline: Date | null; status: SeminarStatus },
  >(s: T, registered: number, now: Date) {
    const seatsLeft = s.quota === null ? null : Math.max(0, s.quota - registered);
    const closed = registrationClosesAt(s) < now;
    const phase = seminarPhase(s, now);
    return { ...s, phase, registered, seatsLeft, registrationOpen: s.status === 'published' && !closed && seatsLeft !== 0 };
  }

  // ------------------------------------------------------------ alumni

  /** Email yang dipakai alumni untuk pendaftaran seminar: email login, atau email di data alumni. */
  private async alumniIdentity(userId: bigint) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, alumni: { select: { name: true, email: true, phone: true, studyProgram: { select: { name: true, level: true } } } } },
    });
    if (!user.alumni) throw forbidden('Akun ini tidak terhubung ke data alumni.');
    const email = (user.email ?? user.alumni.email)?.toLowerCase() ?? null;
    return { ...user.alumni, email };
  }

  /** Daftar seminar untuk laman alumni, dengan penanda seminar yang sudah ia ikuti. */
  async listForAlumni(userId: bigint) {
    const me = await this.alumniIdentity(userId);
    const seminars = await this.listPublic();
    const mine = me.email
      ? await this.prisma.seminarRegistration.findMany({
          where: { email: me.email, seminarId: { in: seminars.map((s) => s.id) } },
          select: { seminarId: true, seminar: { select: { meetingUrl: true } } },
        })
      : [];
    const byId = new Map(mine.map((r) => [r.seminarId.toString(), r.seminar.meetingUrl]));
    return {
      email: me.email,
      seminars: seminars.map((s) => {
        const registered = byId.has(s.id.toString());
        // Tautan daring hanya untuk alumni yang sudah terdaftar.
        return { ...s, myRegistration: registered, meetingUrl: registered ? (byId.get(s.id.toString()) ?? null) : null };
      }),
    };
  }

  /** Alumni mendaftar dengan data profilnya, tanpa mengisi form lagi. */
  async registerAlumni(userId: bigint, seminarId: bigint) {
    const me = await this.alumniIdentity(userId);
    if (!me.email) {
      throw new AppException('PROFILE_INCOMPLETE', 'Akun Anda belum punya email. Lengkapi email di profil, lalu coba lagi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    return this.register(seminarId, {
      name: me.name,
      email: me.email,
      phone: me.phone ?? undefined,
      institution: `Alumni ${me.studyProgram.level} ${me.studyProgram.name}, Politeknik TEDC`,
      participantType: 'alumni',
    });
  }

  async register(seminarId: bigint, input: RegistrationInput) {
    const email = input.email.trim().toLowerCase();
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Kunci baris seminar supaya dua pendaftar terakhir tidak sama-sama lolos cek kuota.
        await tx.$queryRaw`SELECT id FROM seminars WHERE id = ${seminarId} FOR UPDATE`;
        const seminar = await tx.seminar.findFirst({ where: { id: seminarId, deletedAt: null } });
        if (!seminar || (seminar.status !== 'published' && seminar.status !== 'cancelled')) throw notFound('Seminar');
        if (seminar.status === 'cancelled') throw new AppException('CONFLICT', 'Seminar ini dibatalkan.', HttpStatus.CONFLICT);
        if (registrationClosesAt(seminar) < new Date()) {
          throw new AppException('CONFLICT', 'Pendaftaran seminar ini sudah ditutup.', HttpStatus.CONFLICT);
        }
        if (await tx.seminarRegistration.findUnique({ where: { seminarId_email: { seminarId, email } }, select: { id: true } })) {
          throw new AppException('CONFLICT', 'Email ini sudah terdaftar di seminar tersebut.', HttpStatus.CONFLICT);
        }
        if (seminar.quota !== null) {
          const count = await tx.seminarRegistration.count({ where: { seminarId } });
          if (count >= seminar.quota) throw new AppException('CONFLICT', 'Kuota peserta sudah penuh.', HttpStatus.CONFLICT);
        }
        await tx.seminarRegistration.create({
          data: {
            seminarId,
            name: input.name.trim(),
            email,
            phone: input.phone?.trim() || null,
            institution: input.institution?.trim() || null,
            participantType: input.participantType,
          },
        });
        return {
          title: seminar.title,
          startsAt: seminar.startsAt,
          endsAt: seminar.endsAt,
          mode: seminar.mode,
          location: seminar.location,
          meetingUrl: seminar.meetingUrl,
        };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppException('CONFLICT', 'Email ini sudah terdaftar di seminar tersebut.', HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  // ------------------------------------------------------------ pengelola (admin kampus atau perusahaan pengusul)

  /** Admin: semua seminar. Perusahaan: hanya seminar miliknya. */
  private async load(actor: SeminarActorCtx, id: bigint) {
    if (actor.kind === 'admin') await this.assertManager(actor.user);
    const row = await this.prisma.seminar.findFirst({
      where: { id, deletedAt: null, ...(actor.kind === 'company' ? { companyId: actor.companyId } : {}) },
      include: { _count: { select: { registrations: true } } },
    });
    if (!row) throw notFound('Seminar');
    return row;
  }

  /** Perusahaan hanya mengubah usulan yang belum diajukan atau ditolak; isi yang sudah disetujui dikunci. */
  private assertEditable(actor: SeminarActorCtx, s: { status: SeminarStatus }) {
    if (s.status === 'cancelled') throw new AppException('CONFLICT', 'Seminar yang dibatalkan tidak bisa diubah.', HttpStatus.CONFLICT);
    if (actor.kind === 'company' && !companyCanEdit(s.status)) {
      throw new AppException(
        'CONFLICT',
        s.status === 'pending'
          ? 'Usulan sedang diverifikasi admin. Tarik pengajuan dulu bila ingin mengubahnya.'
          : 'Seminar sudah disetujui. Hubungi admin kampus untuk perubahan.',
        HttpStatus.CONFLICT,
      );
    }
  }

  private async assertManager(user: AuthUser) {
    if (!(await isUniversityScope(this.prisma, user))) throw forbidden('Seminar dikelola admin tingkat universitas.');
  }

  private validate(input: Partial<SeminarInput>, current?: { startsAt: Date; endsAt: Date | null; registrationDeadline: Date | null }) {
    const startsAt = input.startsAt ?? current?.startsAt;
    const endsAt = input.endsAt === undefined ? current?.endsAt : input.endsAt;
    const deadline = input.registrationDeadline === undefined ? current?.registrationDeadline : input.registrationDeadline;
    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new AppException('VALIDATION_FAILED', 'Waktu selesai harus setelah waktu mulai.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (startsAt && deadline && deadline > startsAt) {
      throw new AppException('VALIDATION_FAILED', 'Batas pendaftaran tidak boleh setelah seminar dimulai.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  /** Dicek saat publikasi/pengajuan supaya draf boleh disimpan setengah jadi. */
  private assertPublishable(s: { mode: SeminarMode; location: string | null; meetingUrl: string | null; startsAt: Date }) {
    if (s.startsAt < new Date()) {
      throw new AppException('VALIDATION_FAILED', 'Waktu seminar sudah lewat. Ubah jadwal terlebih dulu.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (s.mode !== 'online' && !s.location?.trim()) {
      throw new AppException('VALIDATION_FAILED', 'Isi lokasi untuk seminar luring atau hybrid.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    if (s.mode !== 'offline' && !s.meetingUrl?.trim()) {
      throw new AppException('VALIDATION_FAILED', 'Seminar daring atau hybrid perlu tautan ruang pertemuan.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  private managerView<T extends { id: bigint; flyerPath: string | null; quota: number | null; startsAt: Date; endsAt: Date | null; registrationDeadline: Date | null; status: SeminarStatus }>(
    { flyerPath, ...s }: T,
    registered: number,
    now: Date,
  ) {
    return {
      ...this.withAvailability(s, registered, now),
      // Pengelola juga perlu pratinjau flyer yang belum tayang, jadi pakai URL bertanda tangan.
      flyerUrl: flyerPath ? this.storage.signedUrl(flyerPath, `flyer-${s.id}${flyerPath.slice(flyerPath.lastIndexOf('.'))}`, 3600) : null,
    };
  }

  async listForAdmin(user: AuthUser) {
    await this.assertManager(user);
    const now = new Date();
    const rows = await this.prisma.seminar.findMany({
      // Draf milik perusahaan masih ruang kerja mereka; admin baru melihatnya setelah diajukan.
      where: { deletedAt: null, OR: [{ companyId: null }, { status: { not: 'draft' } }] },
      include: {
        _count: { select: { registrations: true } },
        createdBy: { select: { name: true } },
        company: { select: { id: true, name: true, contactName: true, contactPhone: true, contactEmail: true } },
      },
      orderBy: { startsAt: 'desc' },
    });
    return rows.map(({ _count, ...s }) => this.managerView(s, _count.registrations, now));
  }

  async listForCompany(companyId: bigint) {
    const now = new Date();
    const rows = await this.prisma.seminar.findMany({
      where: { deletedAt: null, companyId },
      include: { _count: { select: { registrations: true } }, reviewedBy: { select: { name: true } } },
      orderBy: { startsAt: 'desc' },
    });
    // Tautan daring tetap terlihat oleh perusahaan pengusul (mereka panitianya).
    return rows.map(({ _count, ...s }) => this.managerView(s, _count.registrations, now));
  }

  async create(actor: SeminarActorCtx, input: SeminarInput, meta: RequestMeta) {
    if (actor.kind === 'admin') await this.assertManager(actor.user);
    this.validate(input);
    const row = await this.prisma.seminar.create({
      data: { ...input, createdById: actor.user.id, status: 'draft', companyId: actor.kind === 'company' ? actor.companyId : null },
    });
    await this.audit.log({ userId: actor.user.id, action: 'seminar.create', subjectType: 'seminar', subjectId: row.id, newValues: { title: row.title, companyId: row.companyId?.toString() ?? null }, meta });
    return row;
  }

  async update(actor: SeminarActorCtx, id: bigint, input: Partial<SeminarInput>, meta: RequestMeta) {
    const current = await this.load(actor, id);
    this.assertEditable(actor, current);
    this.validate(input, current);
    if (input.quota != null && input.quota < current._count.registrations) {
      throw new AppException('VALIDATION_FAILED', `Sudah ada ${current._count.registrations} pendaftar; kuota tidak bisa lebih kecil dari itu.`, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const row = await this.prisma.seminar.update({ where: { id }, data: input });
    await this.audit.log({ userId: actor.user.id, action: 'seminar.update', subjectType: 'seminar', subjectId: id, newValues: { title: row.title }, meta });
    return row;
  }

  async setFlyer(actor: SeminarActorCtx, id: bigint, file: Express.Multer.File | undefined, meta: RequestMeta) {
    const current = await this.load(actor, id);
    this.assertEditable(actor, current);
    if (!file) throw new AppException('VALIDATION_FAILED', 'Pilih gambar flyer.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (file.size > MAX_UPLOAD_BYTES) throw new AppException('VALIDATION_FAILED', 'Ukuran flyer maksimal 5 MB.', HttpStatus.UNPROCESSABLE_ENTITY);
    const type = FLYER_TYPES.find((t) => t.test(file.buffer));
    if (!type) throw new AppException('VALIDATION_FAILED', 'Flyer harus berupa gambar JPG, PNG, atau WebP.', HttpStatus.UNPROCESSABLE_ENTITY);

    const path = await this.storage.save(`seminars/${id}`, `flyer${type.ext}`, file.buffer);
    await this.prisma.seminar.update({ where: { id }, data: { flyerPath: path } });
    if (current.flyerPath) await this.storage.remove(current.flyerPath);
    await this.audit.log({ userId: actor.user.id, action: 'seminar.flyer', subjectType: 'seminar', subjectId: id, newValues: { flyer: 'uploaded' }, meta });
    return { ok: true };
  }

  async removeFlyer(actor: SeminarActorCtx, id: bigint, meta: RequestMeta) {
    const current = await this.load(actor, id);
    this.assertEditable(actor, current);
    if (!current.flyerPath) return { ok: true };
    await this.prisma.seminar.update({ where: { id }, data: { flyerPath: null } });
    await this.storage.remove(current.flyerPath);
    await this.audit.log({ userId: actor.user.id, action: 'seminar.flyer', subjectType: 'seminar', subjectId: id, newValues: { flyer: 'removed' }, meta });
    return { ok: true };
  }

  /** Draf (atau usulan ditolak) tanpa pendaftar boleh dihapus; selebihnya dibatalkan agar data pendaftar tetap ada. */
  async remove(actor: SeminarActorCtx, id: bigint, meta: RequestMeta) {
    const current = await this.load(actor, id);
    const deletable = (current.status === 'draft' || current.status === 'rejected') && current._count.registrations === 0;
    if (!deletable) {
      throw new AppException('CONFLICT', 'Hanya draf tanpa pendaftar yang bisa dihapus. Batalkan seminar ini sebagai gantinya.', HttpStatus.CONFLICT);
    }
    await this.prisma.seminar.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({ userId: actor.user.id, action: 'seminar.delete', subjectType: 'seminar', subjectId: id, oldValues: { title: current.title }, meta });
    return { ok: true };
  }

  // ---- alur usulan perusahaan

  /** Perusahaan mengajukan usulan; data harus sudah lengkap supaya admin tinggal memutuskan. */
  async submit(actor: CompanyActor, id: bigint, meta: RequestMeta) {
    const current = await this.load(actor, id);
    if (!canTransitionSeminar(current.status, 'pending', 'company')) {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Usulan ini sudah diajukan atau sudah diputuskan.', HttpStatus.CONFLICT);
    }
    this.assertPublishable(current);
    const row = await this.prisma.seminar.update({ where: { id }, data: { status: 'pending', submittedAt: new Date(), reviewNote: null } });
    await this.audit.log({ userId: actor.user.id, action: 'seminar.submit', subjectType: 'seminar', subjectId: id, oldValues: { status: current.status }, newValues: { status: 'pending' }, meta });
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: actor.companyId }, select: { name: true } });
    try {
      await this.notifications.notify(await this.companies.reviewerIds(), {
        type: 'seminar.submitted',
        title: `${company.name} mengusulkan seminar`,
        body: row.title,
        data: { url: '/admin/seminar' },
      });
    } catch (e) {
      this.logger.error(`Gagal memberi tahu admin soal usulan seminar ${id}: ${(e as Error).message}`);
    }
    return row;
  }

  async withdraw(actor: CompanyActor, id: bigint, meta: RequestMeta) {
    const current = await this.load(actor, id);
    if (!canTransitionSeminar(current.status, 'draft', 'company')) {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya usulan yang menunggu verifikasi yang bisa ditarik.', HttpStatus.CONFLICT);
    }
    // Syarat status di WHERE mencegah balapan dengan keputusan admin di saat bersamaan.
    const { count } = await this.prisma.seminar.updateMany({ where: { id, status: 'pending' }, data: { status: 'draft', submittedAt: null } });
    if (!count) throw new AppException('INVALID_STATUS_TRANSITION', 'Status usulan baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
    await this.audit.log({ userId: actor.user.id, action: 'seminar.withdraw', subjectType: 'seminar', subjectId: id, oldValues: { status: 'pending' }, newValues: { status: 'draft' }, meta });
    return { ok: true };
  }

  // ---- keputusan admin

  /**
   * publish: tayangkan draf kampus, atau setujui usulan perusahaan (pending).
   * reject: tolak usulan perusahaan, alasan wajib. cancel: batalkan seminar yang belum dimulai.
   */
  async setStatus(user: AuthUser, id: bigint, to: SeminarStatus, note: string | undefined, meta: RequestMeta) {
    const current = await this.load({ kind: 'admin', user }, id);
    if (!canTransitionSeminar(current.status, to, 'admin')) {
      throw new AppException('INVALID_STATUS_TRANSITION', `Seminar berstatus ${current.status} tidak bisa diubah ke ${to}.`, HttpStatus.CONFLICT);
    }
    const reason = note?.trim() || null;
    if (to === 'rejected' && !reason) throw new AppException('VALIDATION_FAILED', 'Alasan penolakan wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (to === 'published') this.assertPublishable(current);
    if (to === 'cancelled' && current.status === 'published' && current.startsAt <= new Date()) {
      throw new AppException('INVALID_STATUS_TRANSITION', 'Seminar sudah berlangsung atau terlaksana, jadi tidak bisa dibatalkan.', HttpStatus.CONFLICT);
    }
    const isReview = current.status === 'pending';
    const { count } = await this.prisma.seminar.updateMany({
      where: { id, status: current.status },
      data: {
        status: to,
        ...(isReview ? { reviewedById: user.id, reviewedAt: new Date(), reviewNote: reason } : {}),
        // Diingat agar admin bisa memulihkan ke kondisi semula.
        ...(to === 'cancelled' ? { statusBeforeCancel: current.status } : {}),
      },
    });
    if (!count) throw new AppException('INVALID_STATUS_TRANSITION', 'Status seminar baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
    const row = await this.prisma.seminar.findUniqueOrThrow({ where: { id } });
    await this.audit.log({
      userId: user.id,
      action: `seminar.${isReview && to === 'published' ? 'approve' : to}`,
      subjectType: 'seminar',
      subjectId: id,
      oldValues: { status: current.status },
      newValues: { status: to, note: reason },
      meta,
    });
    if (to === 'published') await this.announcePublished(row);
    if (to === 'cancelled' && current.status === 'published') await this.announceCancelled(row);
    if (row.companyId && isReview) await this.notifyCompany(row.companyId, row, to === 'published' ? 'approved' : 'rejected', reason);
    if (row.companyId && to === 'cancelled') await this.notifyCompany(row.companyId, row, 'cancelled', reason);
    return row;
  }

  /**
   * Pulihkan seminar yang dibatalkan. Tujuan status ditentukan restoreTarget():
   * tayang lagi bila memungkinkan, selain itu kembali ke "menunggu verifikasi" (usulan perusahaan) atau draf (seminar kampus).
   */
  async restore(user: AuthUser, id: bigint, meta: RequestMeta) {
    const current = await this.load({ kind: 'admin', user }, id);
    let publishable = true;
    try {
      this.assertPublishable(current);
    } catch {
      publishable = false;
    }
    const to = restoreTarget(current, { hasRegistrations: current._count.registrations > 0, publishable });
    if (!to) throw new AppException('INVALID_STATUS_TRANSITION', 'Hanya seminar yang dibatalkan yang bisa dipulihkan.', HttpStatus.CONFLICT);

    const { count } = await this.prisma.seminar.updateMany({
      where: { id, status: 'cancelled' },
      data: { status: to, statusBeforeCancel: null, ...(to === 'pending' ? { submittedAt: new Date() } : {}) },
    });
    if (!count) throw new AppException('INVALID_STATUS_TRANSITION', 'Status seminar baru saja berubah. Muat ulang halaman.', HttpStatus.CONFLICT);
    await this.audit.log({ userId: user.id, action: 'seminar.restore', subjectType: 'seminar', subjectId: id, oldValues: { status: 'cancelled' }, newValues: { status: to }, meta });

    if (to === 'published') {
      // Pendaftar lama tetap tersimpan; kabari mereka bahwa seminar jadi dilaksanakan.
      await this.notifyRegistrants(current, 'seminar.restored', `Seminar kembali dijadwalkan: ${current.title}`, 'Seminar yang sempat dibatalkan kembali dilaksanakan. Pendaftaran Anda tetap berlaku.');
    }
    if (current.companyId) await this.notifyCompany(current.companyId, current, to === 'published' ? 'restored' : 'restored_review', null);
    return { status: to };
  }

  private async notifyCompany(
    companyId: bigint,
    s: { id: bigint; title: string },
    what: 'approved' | 'rejected' | 'cancelled' | 'restored' | 'restored_review',
    reason: string | null,
  ) {
    try {
      const members = await this.prisma.companyUser.findMany({ where: { companyId }, select: { userId: true } });
      const titles = {
        approved: `Seminar "${s.title}" disetujui dan sudah tayang`,
        rejected: `Usulan seminar "${s.title}" belum disetujui`,
        cancelled: `Seminar "${s.title}" dibatalkan admin kampus`,
        restored: `Seminar "${s.title}" dipulihkan dan tayang kembali`,
        restored_review: `Seminar "${s.title}" dipulihkan dan menunggu verifikasi ulang admin`,
      };
      await this.notifications.notify(
        members.map((m) => m.userId),
        { type: `seminar.${what}`, title: titles[what], body: reason ?? undefined, data: { url: '/perusahaan/seminar' } },
      );
    } catch (e) {
      this.logger.error(`Gagal memberi tahu perusahaan soal seminar ${s.id}: ${(e as Error).message}`);
    }
  }

  private dateText(d: Date) {
    return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(d) + ' WIB';
  }

  /** Kegagalan notifikasi dicatat saja; publikasi seminar sudah tersimpan. */
  private async announcePublished(s: { id: bigint; title: string; startsAt: Date }) {
    try {
      await this.notifications.notifyAlumni({
        type: 'seminar.published',
        title: `Seminar baru: ${s.title}`,
        body: `Dilaksanakan ${this.dateText(s.startsAt)}. Daftar langsung dari menu Seminar.`,
        data: { url: '/seminar-alumni' },
      });
    } catch (e) {
      this.logger.error(`Gagal mengirim notifikasi seminar ${s.id}: ${(e as Error).message}`);
    }
  }

  /** Beri tahu alumni yang sudah mendaftar (dicocokkan lewat email akun) bahwa seminar batal. */
  private announceCancelled(s: { id: bigint; title: string }) {
    return this.notifyRegistrants(s, 'seminar.cancelled', `Seminar dibatalkan: ${s.title}`, 'Mohon maaf, seminar yang Anda daftari dibatalkan panitia.');
  }

  /** Notifikasi ke alumni berakun yang terdaftar di seminar ini (dicocokkan lewat email). Gagal kirim hanya dicatat. */
  private async notifyRegistrants(s: { id: bigint; title: string }, type: string, title: string, body: string) {
    try {
      const emails = (await this.prisma.seminarRegistration.findMany({ where: { seminarId: s.id }, select: { email: true } })).map((r) => r.email);
      if (!emails.length) return;
      const users = await this.prisma.user.findMany({
        where: { role: 'alumni', status: 'active', deletedAt: null, OR: [{ email: { in: emails } }, { alumni: { email: { in: emails } } }] },
        select: { id: true },
      });
      await this.notifications.notify(users.map((u) => u.id), { type, title, body, data: { url: '/seminar-alumni' } });
    } catch (e) {
      this.logger.error(`Gagal mengirim notifikasi ${type} seminar ${s.id}: ${(e as Error).message}`);
    }
  }

  // ---- peserta

  async registrations(actor: SeminarActorCtx, id: bigint) {
    const seminar = await this.load(actor, id);
    const rows = await this.prisma.seminarRegistration.findMany({ where: { seminarId: id }, orderBy: { createdAt: 'asc' } });
    return { seminar: { id: seminar.id, title: seminar.title }, registrations: rows };
  }

  /** Daftar peserta sebagai .xlsx. Ekspor data pribadi dicatat di audit log. */
  async exportRegistrations(actor: SeminarActorCtx, id: bigint, meta: RequestMeta) {
    const seminar = await this.load(actor, id);
    const rows = await this.prisma.seminarRegistration.findMany({ where: { seminarId: id }, orderBy: { createdAt: 'asc' } });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Tracer Study Politeknik TEDC';
    const sheet = wb.addWorksheet('Peserta');
    sheet.columns = [
      { header: 'No', key: 'no', width: 6 },
      { header: 'Nama', key: 'name', width: 30 },
      { header: 'Email', key: 'email', width: 32 },
      { header: 'No. HP', key: 'phone', width: 18 },
      { header: 'Kategori', key: 'type', width: 24 },
      { header: 'Instansi', key: 'institution', width: 32 },
      { header: 'Waktu daftar', key: 'createdAt', width: 20 },
    ];
    // Nilai diawali =,+,-,@ dinetralkan agar tidak dibaca sebagai rumus oleh Excel.
    const safe = (v: string | null) => (v && /^[=+\-@]/.test(v) ? `'${v}` : v ?? '');
    rows.forEach((r, i) =>
      sheet.addRow({
        no: i + 1,
        name: safe(r.name),
        email: safe(r.email),
        phone: safe(r.phone),
        type: participantLabel[r.participantType],
        institution: safe(r.institution),
        createdAt: r.createdAt,
      }),
    );
    sheet.getColumn('createdAt').numFmt = 'dd/mm/yyyy hh:mm';
    sheet.getColumn('phone').numFmt = '@';
    const header = sheet.getRow(1);
    header.font = { bold: true };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: 'A1', to: 'G1' };

    const info = wb.addWorksheet('Info seminar');
    info.columns = [{ width: 22 }, { width: 60 }];
    const infoRows: [string, string | number | Date][] = [
      ['Judul', seminar.title],
      ['Mulai', seminar.startsAt],
      ['Selesai', seminar.endsAt ?? '-'],
      ['Mode', modeLabel[seminar.mode]],
      ['Lokasi', seminar.location ?? '-'],
      ['Kuota', seminar.quota ?? 'Tidak dibatasi'],
      ['Jumlah pendaftar', rows.length],
      ['Diekspor', new Date()],
    ];
    infoRows.forEach((r) => info.addRow(r));
    info.getColumn(1).font = { bold: true };
    info.getColumn(2).numFmt = 'dd/mm/yyyy hh:mm';

    await this.audit.log({ userId: actor.user.id, action: 'seminar.export_registrations', subjectType: 'seminar', subjectId: id, newValues: { rows: rows.length }, meta });
    const slug = seminar.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'seminar';
    return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `peserta-${slug}.xlsx` };
  }
}
