// Nilai enum harus identik dengan apps/api/prisma/schema.prisma.

export const TracerStatus = {
  belum_mengisi: 'belum_mengisi',
  sedang_mengisi: 'sedang_mengisi',
  selesai: 'selesai',
} as const;
export type TracerStatus = keyof typeof TracerStatus;

export const ApplicationStatus = {
  applied: 'applied',
  reviewed: 'reviewed',
  interview: 'interview',
  hired: 'hired',
  rejected: 'rejected',
  withdrawn: 'withdrawn',
} as const;
export type ApplicationStatus = keyof typeof ApplicationStatus;

export const FINAL_APPLICATION_STATUSES: readonly ApplicationStatus[] = ['hired', 'rejected', 'withdrawn'];

// Lompat maju boleh (review terlewati), mundur tidak, status final terkunci.
export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  applied: ['reviewed', 'interview', 'hired', 'rejected', 'withdrawn'],
  reviewed: ['interview', 'hired', 'rejected', 'withdrawn'],
  // Setelah dijadwalkan wawancara alumni tidak bisa menarik lamaran; ia menjawab lanjut / tidak lanjut wawancara.
  interview: ['hired', 'rejected'],
  hired: [],
  rejected: [],
  withdrawn: [],
};

export const CompanyStatus = {
  draft: 'draft',
  pending: 'pending',
  approved: 'approved',
  rejected: 'rejected',
  suspended: 'suspended',
} as const;
export type CompanyStatus = keyof typeof CompanyStatus;

/** pending/rejected: lowongan perusahaan wajib diverifikasi admin sebelum tayang. */
export const JobStatus = { draft: 'draft', pending: 'pending', rejected: 'rejected', published: 'published', closed: 'closed' } as const;
export type JobStatus = keyof typeof JobStatus;

export type UserRole = 'super_admin' | 'admin_tracer' | 'alumni' | 'employer';
export type ActivityType = 'bekerja' | 'wiraswasta' | 'studi_lanjut' | 'mencari_kerja';

export const ErrorCode = {
  TRACER_NOT_COMPLETED: 'TRACER_NOT_COMPLETED',
  COMPANY_NOT_APPROVED: 'COMPANY_NOT_APPROVED',
  ACCOUNT_NOT_ACTIVE: 'ACCOUNT_NOT_ACTIVE',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  JOB_CLOSED: 'JOB_CLOSED',
  ALREADY_APPLIED: 'ALREADY_APPLIED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  RATE_LIMITED: 'RATE_LIMITED',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  FORBIDDEN: 'FORBIDDEN',
  PERIOD_CLOSED: 'PERIOD_CLOSED',
  PROFILE_INCOMPLETE: 'PROFILE_INCOMPLETE',
  NIB_TAKEN: 'NIB_TAKEN',
  UNAUTHORIZED: 'UNAUTHORIZED',
  CONFLICT: 'CONFLICT',
  TWO_FACTOR_REQUIRED: 'TWO_FACTOR_REQUIRED',
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
} as const;
export type ErrorCode = keyof typeof ErrorCode;

export interface ApiError {
  code: ErrorCode;
  message: string;
  meta?: Record<string, unknown>;
}

export interface MeResponse {
  id: string;
  name: string;
  role: UserRole;
  mustChangePassword: boolean;
  /** Alumni yang diaktifkan admin belum memberi persetujuan pemrosesan data (UU PDP). */
  consentRequired: boolean;
  tracerCompleted: boolean | null;
  /** Alumni: semua butir profil wajib sudah terisi. */
  profileCompleted: boolean | null;
  /** Alumni: lowongan, undangan, lamaran, seminar terbuka (profil lengkap + kuesioner terkirim). */
  portalOpen: boolean | null;
  companyStatus: CompanyStatus | null;
  companyRejectionReason: string | null;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  /** Super admin wajib 2FA: selama false, semua endpoint selain /auth ditolak. */
  twoFactorSetupRequired: boolean;
  /** Admin tracer: 'universitas' bisa kelola kuesioner/periode/perusahaan; 'terbatas' hanya data dalam scope. */
  adminScope: 'universitas' | 'terbatas' | null;
  /** Sesi "login as": akun asli (super admin / admin universitas) yang sedang memakai akun ini. */
  impersonatedBy: { id: string; name: string } | null;
}
