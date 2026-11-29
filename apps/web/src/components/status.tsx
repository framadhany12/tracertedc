import type { ApplicationStatus, CompanyStatus, JobStatus, TracerStatus } from '@tracer/shared';
import { useNavigate } from 'react-router-dom';
import { applicationStatusLabel, companyStatusLabel, cooperationStatusLabel, jobStatusLabel, tracerStatusLabel } from '../lib/labels';
import { Badge, ButtonLink, Notice, PageHeader } from './ui';

const appTone = { applied: 'neutral', reviewed: 'info', interview: 'warn', hired: 'success', rejected: 'error', withdrawn: 'neutral' } as const;
const companyTone = { draft: 'neutral', pending: 'warn', approved: 'success', rejected: 'error', suspended: 'error' } as const;
const jobTone = { draft: 'neutral', pending: 'warn', rejected: 'error', published: 'success', closed: 'neutral' } as const;
const tracerTone = { belum_mengisi: 'error', sedang_mengisi: 'warn', selesai: 'success' } as const;

export const ApplicationBadge = ({ status }: { status: ApplicationStatus }) => (
  <Badge tone={appTone[status]}>{applicationStatusLabel[status]}</Badge>
);
export const CompanyBadge = ({ status }: { status: CompanyStatus }) => (
  <Badge tone={companyTone[status]}>{companyStatusLabel[status]}</Badge>
);
const cooperationTone = { submitted: 'warn', in_review: 'info', accepted: 'success', rejected: 'error', cancelled: 'neutral' } as const;
export const CooperationBadge = ({ status }: { status: keyof typeof cooperationTone }) => (
  <Badge tone={cooperationTone[status]}>{cooperationStatusLabel[status]}</Badge>
);
export const JobBadge = ({ status }: { status: JobStatus }) => <Badge tone={jobTone[status]}>{jobStatusLabel[status]}</Badge>;
export const TracerBadge = ({ status }: { status: TracerStatus }) => <Badge tone={tracerTone[status]}>{tracerStatusLabel[status]}</Badge>;

/** Layar ketika API menolak dengan TRACER_NOT_COMPLETED: jelaskan sebabnya dan satu langkah berikutnya. */
export function PortalLocked() {
  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Job portal" title="Selesaikan tracer study dulu">
        Lowongan dan lamaran terbuka setelah kuesioner tracer study angkatan Anda terkirim. Jawaban yang sudah diisi tetap tersimpan.
      </PageHeader>
      <ButtonLink to="/tracer">Lanjutkan kuesioner</ButtonLink>
    </div>
  );
}

export function CompanyLocked({ status }: { status: CompanyStatus | null }) {
  const navigate = useNavigate();
  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Rekrutmen" title="Menunggu verifikasi perusahaan" />
      <Notice tone="warn" action={<button className="min-h-11 text-body-sm font-medium underline underline-offset-4" onClick={() => navigate('/perusahaan')}>Buka profil perusahaan</button>}>
        Lowongan dan daftar pelamar terbuka setelah admin kampus menyetujui perusahaan Anda. Status sekarang: {status ? companyStatusLabel[status] : 'belum terhubung ke perusahaan'}.
      </Notice>
    </div>
  );
}
