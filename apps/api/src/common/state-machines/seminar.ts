import type { SeminarStatus } from '@prisma/client';

export type SeminarActor = 'admin' | 'company';

/**
 * Seminar kampus: draft -> published -> cancelled.
 * Usulan perusahaan: draft -> pending (diajukan) -> published (disetujui admin) | rejected (ditolak) -> pending (ajukan ulang).
 * Perusahaan boleh menarik pengajuan (pending -> draft). Dibatalkan bersifat final.
 */
const TRANSITIONS: Record<SeminarActor, Record<SeminarStatus, readonly SeminarStatus[]>> = {
  admin: {
    draft: ['published', 'cancelled'],
    pending: ['published', 'rejected'],
    rejected: [],
    published: ['cancelled'],
    cancelled: [],
  },
  company: {
    draft: ['pending'],
    pending: ['draft'],
    rejected: ['pending'],
    published: [],
    cancelled: [],
  },
};

export const canTransitionSeminar = (from: SeminarStatus, to: SeminarStatus, actor: SeminarActor = 'admin') =>
  TRANSITIONS[actor][from].includes(to);

/**
 * Pemulihan seminar dibatalkan (hanya admin; di luar TRANSITIONS agar pembatalan tetap final untuk alur biasa).
 * - Sebelumnya tayang, jadwal masih di depan, dan data lengkap → tayang lagi.
 * - Selain itu → usulan perusahaan kembali "menunggu verifikasi", seminar kampus kembali draf,
 *   supaya admin bisa membetulkan jadwal dulu sebelum menayangkan.
 * Data lama tanpa `statusBeforeCancel`: dianggap pernah tayang bila milik perusahaan
 * (usulan hanya bisa dibatalkan setelah tayang) atau sudah ada pendaftar.
 */
export function restoreTarget(
  s: { status: SeminarStatus; statusBeforeCancel: SeminarStatus | null; companyId: unknown; startsAt: Date },
  opts: { hasRegistrations: boolean; publishable: boolean },
  now = new Date(),
): SeminarStatus | null {
  if (s.status !== 'cancelled') return null;
  const before = s.statusBeforeCancel ?? (s.companyId || opts.hasRegistrations ? 'published' : 'draft');
  if (before === 'published' && s.startsAt > now && opts.publishable) return 'published';
  return s.companyId ? 'pending' : 'draft';
}

/** Perusahaan hanya boleh mengubah isi usulan yang belum diajukan atau yang ditolak. */
export const companyCanEdit = (status: SeminarStatus) => status === 'draft' || status === 'rejected';

/** Pendaftaran ditutup pada batas pendaftaran, atau saat seminar dimulai bila batas tidak diisi. */
export const registrationClosesAt = (s: { startsAt: Date; registrationDeadline: Date | null }) => s.registrationDeadline ?? s.startsAt;

/** Seminar tanpa jam selesai dianggap berlangsung 3 jam. */
export const DEFAULT_SEMINAR_DURATION_MS = 3 * 3600_000;
export const seminarEndsAt = (s: { startsAt: Date; endsAt: Date | null }) => s.endsAt ?? new Date(s.startsAt.getTime() + DEFAULT_SEMINAR_DURATION_MS);

/**
 * Fase tampilan, diturunkan dari status + jadwal (tidak disimpan) sehingga "terlaksana"
 * selalu akurat tanpa job terjadwal. Seminar dibatalkan tidak pernah menjadi terlaksana.
 */
export type SeminarPhase = 'draft' | 'pending' | 'rejected' | 'cancelled' | 'upcoming' | 'ongoing' | 'completed';

export function seminarPhase(s: { status: SeminarStatus; startsAt: Date; endsAt: Date | null }, now = new Date()): SeminarPhase {
  if (s.status !== 'published') return s.status;
  if (now < s.startsAt) return 'upcoming';
  return now < seminarEndsAt(s) ? 'ongoing' : 'completed';
}
