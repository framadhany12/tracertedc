import type { ApplicationStatus, CompanyStatus, JobStatus, TracerStatus } from '@tracer/shared';

export const tracerStatusLabel: Record<TracerStatus, string> = {
  belum_mengisi: 'Belum mengisi',
  sedang_mengisi: 'Sedang mengisi',
  selesai: 'Selesai',
};

export const applicationStatusLabel: Record<ApplicationStatus, string> = {
  applied: 'Terkirim',
  reviewed: 'Ditinjau',
  interview: 'Wawancara',
  hired: 'Diterima',
  rejected: 'Tidak dilanjutkan',
  withdrawn: 'Ditarik',
};

export const companyStatusLabel: Record<CompanyStatus, string> = {
  draft: 'Belum diajukan',
  pending: 'Menunggu verifikasi',
  approved: 'Terverifikasi',
  rejected: 'Ditolak',
  suspended: 'Disuspend',
};

export const jobStatusLabel: Record<JobStatus, string> = { draft: 'Draf', published: 'Tayang', closed: 'Ditutup' };

export const employmentTypeLabel: Record<string, string> = {
  full_time: 'Penuh waktu',
  part_time: 'Paruh waktu',
  kontrak: 'Kontrak',
  magang: 'Magang',
  freelance: 'Freelance',
};

export const workModeLabel: Record<string, string> = { onsite: 'Di kantor', remote: 'Jarak jauh', hybrid: 'Hybrid' };

export const activityLabel: Record<string, string> = {
  bekerja: 'Bekerja',
  wiraswasta: 'Wiraswasta',
  studi_lanjut: 'Studi lanjut',
  mencari_kerja: 'Mencari kerja',
  belum_diketahui: 'Belum diketahui',
};

export const relevanceLabel: Record<string, string> = { tinggi: 'Erat', sedang: 'Cukup erat', rendah: 'Kurang erat' };
