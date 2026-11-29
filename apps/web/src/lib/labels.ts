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

export const cooperationTypeLabel: Record<string, string> = {
  rekrutmen: 'Rekrutmen lulusan',
  magang: 'Magang / PKL mahasiswa',
  penelitian: 'Penelitian & pengembangan',
  pelatihan: 'Pelatihan & sertifikasi',
  praktisi_mengajar: 'Praktisi mengajar / kuliah tamu',
  lainnya: 'Lainnya',
};

/** "Magang / PKL mahasiswa, Rekrutmen lulusan" — urut sesuai daftar label, bukan urutan simpan. */
export const cooperationTypesText = (types: { type: string }[]) => {
  const picked = new Set(types.map((t) => t.type));
  return Object.keys(cooperationTypeLabel)
    .filter((k) => picked.has(k))
    .map((k) => cooperationTypeLabel[k])
    .join(', ');
};

export const cooperationStatusLabel: Record<string, string> = {
  submitted: 'Diajukan',
  in_review: 'Ditinjau',
  accepted: 'Diterima',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
};

export const seminarModeLabel: Record<string, string> = { offline: 'Luring', online: 'Daring', hybrid: 'Hybrid' };
export const seminarStatusLabel: Record<string, string> = { draft: 'Draf', published: 'Tayang', cancelled: 'Dibatalkan' };
/** Label status di admin: seminar tayang yang jadwalnya lewat menjadi Terlaksana. */
export const seminarPhaseLabel: Record<string, string> = {
  draft: 'Draf',
  pending: 'Menunggu verifikasi',
  rejected: 'Ditolak',
  upcoming: 'Tayang',
  ongoing: 'Berlangsung',
  completed: 'Terlaksana',
  cancelled: 'Dibatalkan',
};
export const participantTypeLabel: Record<string, string> = {
  alumni: 'Alumni Politeknik TEDC',
  mahasiswa: 'Mahasiswa',
  umum: 'Umum',
  perusahaan: 'Perwakilan perusahaan',
};

export const jobStatusLabel: Record<JobStatus, string> = {
  draft: 'Draf',
  pending: 'Menunggu verifikasi',
  rejected: 'Ditolak',
  published: 'Tayang',
  closed: 'Ditutup',
};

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
