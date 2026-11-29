import { useQuery, UseQueryResult } from '@tanstack/react-query';
import { CampusContacts } from '../../components/CampusContacts';
import { ApplicationBadge, TracerBadge } from '../../components/status';
import { CountStat } from '../../components/stats/StatParts';
import { ButtonLink, Card, ErrorState, Loading, Notice, PageHeader } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { greetingFor } from '../../lib/dayLabel';
import { formatDate, formatDateTime } from '../../lib/format';
import type { AlumniApplication, AlumniProfile, TracerCurrent } from '../../lib/types';

export function HomePage() {
  const { user } = useAuth();
  const tracer = useQuery({ queryKey: ['tracer'], queryFn: () => get<TracerCurrent>('/alumni/tracer/current') });
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => get<AlumniProfile>('/alumni/profile') });
  const applications = useQuery({
    queryKey: ['applications'],
    queryFn: () => get<AlumniApplication[]>('/alumni/applications'),
    enabled: !!user?.portalOpen,
  });

  if (tracer.isPending || profile.isPending) return <Loading what="beranda" />;
  if (tracer.isError) return <ErrorState error={tracer.error} retry={() => tracer.refetch()} />;
  if (profile.isError) return <ErrorState error={profile.error} retry={() => profile.refetch()} />;

  const t = tracer.data;
  const p = profile.data;
  const pending = t.response && t.response.status !== 'selesai';

  const apps = applications.data ?? [];
  const count = (...statuses: string[]) => apps.filter((a) => statuses.includes(a.status)).length;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <PageHeader eyebrow={`${p.studyProgram.level} ${p.studyProgram.name} · lulus ${formatDate(p.graduationDate)}`} title={`${greetingFor(new Date())}, ${p.name}`} />

        {pending && t.period && t.response ? (
          // Satu-satunya tindakan yang diharapkan dari alumni di halaman ini, jadi satu-satunya isian oranye.
          <section className="rounded-xl bg-brand-strong p-5 text-on-brand sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-h5 text-on-brand">{t.period.name}</h2>
                  <TracerBadge status={t.response.status} />
                </div>
                <p className="mt-2 text-body-md">
                  {t.response.status === 'belum_mengisi'
                    ? 'Jawaban tersimpan otomatis, jadi Anda bisa berhenti dan lanjut kapan saja selama periode masih dibuka.'
                    : `Terakhir tersimpan ${formatDateTime(t.response.lastSavedAt)}. Lanjutkan dari bagian terakhir.`}
                </p>
                <p className="mt-2 text-body-sm">Batas pengisian {formatDate(t.period.endsAt)}.</p>
                {!t.portalOpen && <p className="mt-1 text-body-sm">Lowongan, undangan, lamaran, dan seminar terbuka setelah kuesioner ini terkirim dan profil Anda lengkap.</p>}
              </div>
              <ButtonLink to="/tracer" variant="secondary" className="shrink-0">
                {t.response.status === 'belum_mengisi' ? 'Mulai mengisi' : 'Lanjutkan mengisi'}
              </ButtonLink>
            </div>
          </section>
        ) : !p.profileComplete ? (
          <Notice tone="warn" title="Satu langkah lagi: lengkapi profil" action={<ButtonLink to="/profil">Lengkapi profil</ButtonLink>}>
            Tracer study sudah selesai. Lowongan, undangan perusahaan, lamaran, dan seminar terbuka setelah profil lengkap. Masih kurang:{' '}
            {p.checklist.filter((c) => !c.done).map((c) => c.label).join(', ')}.
          </Notice>
        ) : (
          <Notice tone="success" title="Tracer study sudah selesai" action={<ButtonLink to="/lowongan" variant="accent">Lihat lowongan</ButtonLink>}>
            Terima kasih. Lamar ke perusahaan mitra yang sudah diverifikasi kampus.
          </Notice>
        )}

        {user?.portalOpen && applications.isSuccess && apps.length > 0 && (
          <section aria-labelledby="ringkasan-lamaran" className="mt-8">
            <h2 id="ringkasan-lamaran" className="sr-only">Ringkasan lamaran</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <CountStat variant="tile" value={apps.length} label="Total lamaran" />
              <CountStat variant="tile" value={count('applied', 'reviewed')} label="Sedang diproses" tone="brand" />
              <CountStat variant="tile" value={count('interview')} label="Tahap wawancara" />
              <CountStat variant="tile" value={count('hired')} label="Diterima" />
            </div>
          </section>
        )}

        {user?.portalOpen && (
          <section className="mt-10">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-h5">Lamaran aktif</h2>
              <ButtonLink to="/lamaran" variant="ghost">
                Semua lamaran
              </ButtonLink>
            </div>
            <ActiveApplications query={applications} />
          </section>
        )}

      </div>

      <aside className="flex flex-col gap-4 xl:pt-[88px]">
        <Card>
          <h2 className="text-body-md font-semibold text-ink">Kelengkapan profil</h2>
          <div className="mt-4 flex items-center gap-4">
            <ProgressRing value={p.profileCompleteness} />
            <p className="text-body-sm text-charcoal">
              {p.profileComplete
                ? 'Profil lengkap. Perusahaan bisa menemukan Anda bila Anda mengizinkan di halaman profil.'
                : 'Profil wajib lengkap untuk membuka lowongan, undangan, lamaran, dan seminar.'}
            </p>
          </div>
          {!p.profileComplete && (
            <ul className="mt-4 flex flex-col gap-1 text-body-sm" aria-label="Butir profil">
              {p.checklist.map((c) => (
                <li key={c.key} className={c.done ? 'text-steel line-through' : 'text-ink'}>
                  <span aria-hidden>{c.done ? '✓ ' : '• '}</span>
                  {c.label}
                  <span className="sr-only">{c.done ? ' (sudah)' : ' (belum)'}</span>
                </li>
              ))}
            </ul>
          )}
          <ButtonLink to="/profil" variant="secondary" className="mt-5 w-full">
            {p.profileComplete ? 'Lihat profil' : 'Lengkapi profil'}
          </ButtonLink>
        </Card>
        {t.period && (
          <Card>
            <h2 className="text-body-md font-semibold text-ink">{t.period.name}</h2>
            <p className="mt-1 text-body-sm text-steel">Batas pengisian {formatDate(t.period.endsAt)}.</p>
            {t.response && <div className="mt-3"><TracerBadge status={t.response.status} /></div>}
            {t.response && t.response.revisionCount > 1 && <p className="mt-2 text-caption text-steel">Sudah diperbarui {t.response.revisionCount - 1} kali. Riwayat ada di halaman Tracer study.</p>}
          </Card>
        )}
        <CampusContacts compact />
      </aside>
    </div>
  );
}

/** Cincin persentase; angka tertulis di tengah, jadi warna bukan satu-satunya pembawa arti. */
function ProgressRing({ value }: { value: number }) {
  const r = 15.915;
  return (
    <svg viewBox="0 0 42 42" className="h-20 w-20 shrink-0" role="img" aria-label={`Profil ${value}% lengkap`}>
      <circle cx="21" cy="21" r={r} fill="none" strokeWidth="4.5" className="stroke-current text-surface" />
      <circle
        cx="21"
        cy="21"
        r={r}
        fill="none"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeDasharray={`${value} ${100 - value}`}
        strokeDashoffset="25"
        className="stroke-current text-brand transition-[stroke-dasharray] duration-700 motion-reduce:transition-none"
      />
      <text x="21" y="24" textAnchor="middle" className="fill-current text-ink" style={{ fontSize: 9, fontWeight: 600 }}>{value}%</text>
    </svg>
  );
}

function ActiveApplications({ query }: { query: UseQueryResult<AlumniApplication[]> }) {
  if (query.isPending) return <Loading what="lamaran" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  const active = query.data.filter((a) => ['applied', 'reviewed', 'interview'].includes(a.status));
  if (!active.length) {
    return <p className="mt-3 text-body-md text-steel">Belum ada lamaran yang sedang diproses.</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
      {active.map((a) => {
        const interview = a.interviews.find((i) => i.status === 'proposed' || i.status === 'confirmed');
        return (
          <li key={a.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-body-md font-medium text-ink">{a.jobPosting.title}</p>
              <p className="text-body-sm text-steel">
                {a.jobPosting.company.name}
                {interview && ` · wawancara ${formatDateTime(interview.scheduledAt)}`}
              </p>
            </div>
            <ApplicationBadge status={a.status} />
          </li>
        );
      })}
    </ul>
  );
}
