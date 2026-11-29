import type { ApplicationStatus, CompanyStatus, JobStatus, TracerStatus } from '@tracer/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ApiError, get } from '../lib/api';
import type { AccessGate } from '../lib/types';
import { applicationStatusLabel, companyStatusLabel, cooperationStatusLabel, jobStatusLabel, tracerStatusLabel } from '../lib/labels';
import { Badge, ButtonLink, cx, Notice, PageHeader } from './ui';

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

/** Kode galat API yang berarti menu alumni masih terkunci (profil belum lengkap / kuesioner belum terkirim). */
export const isPortalLocked = (error: unknown) =>
  error instanceof ApiError && (error.code === 'TRACER_NOT_COMPLETED' || error.code === 'PROFILE_INCOMPLETE');

/**
 * Layar ketika menu alumni terkunci: dua syarat (kuesioner tracer & profil lengkap) beserta butir yang kurang,
 * masing-masing dengan satu tombol langkah berikutnya.
 */
export function PortalLocked() {
  const access = useQuery({ queryKey: ['alumni-access'], queryFn: () => get<AccessGate>('/alumni/access') });
  const tracerDone = access.data?.tracer.completed ?? false;
  const profileDone = access.data?.profile.complete ?? false;
  const steps = [
    {
      done: tracerDone,
      title: 'Isi kuesioner tracer study',
      body: tracerDone ? 'Kuesioner sudah terkirim.' : 'Kirim kuesioner tracer study angkatan Anda. Jawaban yang sudah diisi tersimpan otomatis.',
      action: <ButtonLink to="/tracer">Buka kuesioner</ButtonLink>,
    },
    {
      done: profileDone,
      title: 'Lengkapi profil',
      body: profileDone ? 'Profil sudah lengkap.' : `Masih kurang: ${access.data?.profile.missing.join(', ') ?? '…'}.`,
      action: <ButtonLink to="/profil" variant={tracerDone ? 'primary' : 'secondary'}>Lengkapi profil</ButtonLink>,
    },
  ];
  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Akses alumni" title="Lengkapi dua langkah ini dulu">
        Lowongan, undangan perusahaan, lamaran, dan seminar terbuka setelah kuesioner tracer study terkirim dan profil Anda lengkap.
      </PageHeader>
      <ol className="flex flex-col gap-3">
        {steps.map((s, i) => (
          <li key={s.title} className={cx('flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between', s.done ? 'border-hairline bg-success-soft' : 'border-hairline bg-panel')}>
            <div className="flex items-start gap-3">
              <span
                aria-hidden
                className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-caption font-semibold', s.done ? 'bg-success text-on-brand' : 'bg-brand-soft text-brand-deep')}
              >
                {s.done ? '✓' : i + 1}
              </span>
              <div>
                <p className="text-body-sm font-medium text-ink">
                  {s.title}
                  <span className="sr-only">{s.done ? ' (selesai)' : ' (belum)'}</span>
                </p>
                <p className="text-body-sm text-steel">{s.body}</p>
              </div>
            </div>
            {!s.done && access.isSuccess && <div className="shrink-0">{s.action}</div>}
          </li>
        ))}
      </ol>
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
