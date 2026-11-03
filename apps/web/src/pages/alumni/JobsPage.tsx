import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MouseEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApplicationBadge, PortalLocked } from '../../components/status';
import { Badge, ButtonLink, cx, EmptyState, ErrorState, Loading, PageHeader, SearchInput, Select } from '../../components/ui';
import { ApiError, get } from '../../lib/api';
import { formatDate, salaryLabel } from '../../lib/format';
import { employmentTypeLabel, workModeLabel } from '../../lib/labels';
import type { AlumniJob } from '../../lib/types';

const DAY = 86_400_000;

/** "Tutup hari ini / dalam 3 hari / 12 Des 2026" dari tanggal batas. */
function deadlineText(deadline: string) {
  const days = Math.ceil((new Date(deadline).getTime() - Date.now()) / DAY);
  if (days <= 0) return 'Tutup hari ini';
  if (days <= 7) return `Tutup dalam ${days} hari`;
  return `Tutup ${formatDate(deadline)}`;
}

function openedText(publishedAt: string | null) {
  if (!publishedAt) return null;
  const days = Math.floor((Date.now() - new Date(publishedAt).getTime()) / DAY);
  return days <= 0 ? 'Dibuka hari ini' : `Dibuka ${days} hari lalu`;
}

function useIsWide() {
  const query = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

function FitBadge({ job }: { job: AlumniJob }) {
  if (job.applicationStatus) return <ApplicationBadge status={job.applicationStatus} />;
  if (job.fit.matches) return <Badge tone="success">Sesuai profil</Badge>;
  return <Badge tone="warn">{!job.fit.programOk ? 'Prodi berbeda' : 'IPK di bawah syarat'}</Badge>;
}

function Chip({ children }: { children: string }) {
  return <span className="inline-flex items-center rounded-full border border-hairline bg-surface-soft px-2.5 py-0.5 text-caption text-charcoal">{children}</span>;
}

export function JobsPage() {
  const [params, setParams] = useSearchParams();
  const wide = useIsWide();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [workMode, setWorkMode] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [matchingOnly, setMatchingOnly] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const search = new URLSearchParams();
  if (debouncedQ) search.set('q', debouncedQ);
  if (workMode) search.set('workMode', workMode);
  if (employmentType) search.set('employmentType', employmentType);
  if (matchingOnly) search.set('matchingOnly', 'true');

  const jobs = useQuery({
    queryKey: ['jobs', search.toString()],
    queryFn: () => get<AlumniJob[]>(`/alumni/jobs?${search}`),
    placeholderData: keepPreviousData,
  });

  if (jobs.error instanceof ApiError && jobs.error.code === 'TRACER_NOT_COMPLETED') return <PortalLocked />;
  const filtered = !!(debouncedQ || workMode || employmentType || matchingOnly);
  const list = jobs.data ?? [];
  const selectedId = params.get('lowongan');
  const selected = list.find((j) => j.id === selectedId) ?? list[0] ?? null;

  const select = (e: MouseEvent, id: string) => {
    if (!wide) return; // layar sempit: biarkan tautan membuka halaman detail
    e.preventDefault();
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set('lowongan', id);
      return n;
    }, { replace: true });
  };
  const reset = () => {
    setQ('');
    setWorkMode('');
    setEmploymentType('');
    setMatchingOnly(false);
  };

  return (
    <>
      <PageHeader eyebrow="Job portal" title="Lowongan dari mitra kampus">
        Semua perusahaan di sini sudah diverifikasi admin kampus.
      </PageHeader>

      <form role="search" className="flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center" onSubmit={(e) => e.preventDefault()}>
        <label className="sr-only" htmlFor="job-q">Cari lowongan</label>
        <SearchInput id="job-q" placeholder="Cari posisi atau perusahaan" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1" />
        <div className="grid grid-cols-2 gap-3 lg:flex">
          <label className="sr-only" htmlFor="job-mode">Mode kerja</label>
          <Select id="job-mode" value={workMode} onChange={(e) => setWorkMode(e.target.value)} className="lg:w-[200px]">
            <option value="">Semua mode kerja</option>
            {Object.entries(workModeLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <label className="sr-only" htmlFor="job-type">Jenis kerja</label>
          <Select id="job-type" value={employmentType} onChange={(e) => setEmploymentType(e.target.value)} className="lg:w-[200px]">
            <option value="">Semua jenis kerja</option>
            {Object.entries(employmentTypeLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </div>
        <button
          type="button"
          aria-pressed={matchingOnly}
          onClick={() => setMatchingOnly((v) => !v)}
          className={cx(
            'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border px-4 text-body-sm font-medium transition-colors lg:min-h-10',
            matchingOnly ? 'border-brand-strong bg-brand-soft text-brand-deep' : 'border-hairline bg-canvas text-charcoal hover:border-control',
          )}
        >
          <span aria-hidden className={cx('flex h-4 w-4 items-center justify-center rounded-xs border', matchingOnly ? 'border-brand-strong bg-brand-strong text-on-brand' : 'border-control')}>
            {matchingOnly && (
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
            )}
          </span>
          Sesuai prodi & IPK saya
        </button>
      </form>

      <div className="mt-4 flex items-center justify-between gap-3 text-body-sm" aria-live="polite">
        <p className="text-steel">
          {jobs.isSuccess && (
            <>
              <span className="font-semibold text-ink">{list.length}</span> lowongan ditemukan
            </>
          )}
        </p>
        {filtered && (
          <button type="button" onClick={reset} className="inline-flex min-h-11 items-center font-medium text-brand-strong underline-offset-4 hover:underline lg:min-h-8">
            Hapus semua filter
          </button>
        )}
      </div>

      {jobs.isPending ? (
        <Loading what="lowongan" />
      ) : jobs.isError ? (
        <ErrorState error={jobs.error} retry={() => jobs.refetch()} />
      ) : !list.length ? (
        <div className="mt-3">
          <EmptyState
            title={filtered ? 'Tidak ada lowongan yang cocok dengan filter' : 'Belum ada lowongan yang tayang'}
            action={filtered ? <button type="button" onClick={reset} className="min-h-11 text-body-sm font-medium text-brand-strong underline underline-offset-4">Hapus semua filter</button> : undefined}
          >
            {filtered ? 'Coba hapus sebagian filter atau ganti kata kunci.' : 'Lowongan baru muncul di sini begitu perusahaan mitra mempublikasikannya.'}
          </EmptyState>
        </div>
      ) : (
        <div className={cx('mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)]', jobs.isFetching && 'opacity-70 transition-opacity')}>
          <ul className="flex flex-col gap-3">
            {list.map((job) => {
              const active = wide && selected?.id === job.id;
              const opened = openedText(job.publishedAt);
              return (
                <li key={job.id}>
                  <Link
                    to={`/lowongan/${job.id}`}
                    onClick={(e) => select(e, job.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cx(
                      'block rounded-xl border bg-panel p-4 transition-[border-color,background-color,box-shadow] sm:p-5',
                      active ? 'border-brand-strong bg-brand-soft/40 ring-1 ring-brand-strong' : 'border-hairline hover:border-control',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-body-md font-semibold text-ink">{job.title}</p>
                        <p className="mt-0.5 text-body-sm text-charcoal">{job.company.name}</p>
                      </div>
                      <div className="shrink-0"><FitBadge job={job} /></div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {[employmentTypeLabel[job.employmentType], workModeLabel[job.workMode], job.city].filter(Boolean).map((c) => <Chip key={c}>{c as string}</Chip>)}
                      {job.skills.slice(0, 2).map((s) => <Chip key={s.skillId}>{s.skill.name}</Chip>)}
                    </div>
                    <p className="mt-3 text-caption text-steel">
                      {[opened, deadlineText(job.deadline), salaryLabel(job.salaryMin, job.salaryMax)].filter(Boolean).join(' · ')}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>

          {wide && selected && <JobPanel job={selected} />}
        </div>
      )}
    </>
  );
}

/** Ringkasan lowongan terpilih. Melamar tetap di halaman detail (form surat lamaran ada di sana). */
function JobPanel({ job }: { job: AlumniJob }) {
  const facts: [string, string][] = [
    ['Gaji', salaryLabel(job.salaryMin, job.salaryMax)],
    ['Sistem kerja', [workModeLabel[job.workMode], employmentTypeLabel[job.employmentType]].filter(Boolean).join(', ')],
    ['Batas lamaran', formatDate(job.deadline)],
    ['IPK minimum', job.minGpa ? Number(job.minGpa).toFixed(2) : 'Tidak ada syarat'],
  ];
  return (
    <aside aria-label={`Ringkasan lowongan ${job.title}`} className="lg:sticky lg:top-20 lg:self-start">
      <div className="flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden rounded-xl border border-hairline bg-panel">
        <div className="overflow-y-auto p-5">
          <div className="flex flex-wrap gap-2">
            <FitBadge job={job} />
            {job.company.industry && <Badge>{job.company.industry}</Badge>}
          </div>
          <h2 className="mt-3 text-h4">{job.title}</h2>
          <p className="mt-1 text-body-sm text-charcoal">{[job.company.name, job.city].filter(Boolean).join(' · ')}</p>

          <dl className="mt-4 grid grid-cols-2 gap-2">
            {facts.map(([k, v]) => (
              <div key={k} className="rounded-lg border border-hairline-soft bg-panel-raised p-3">
                <dt className="text-micro uppercase text-steel">{k}</dt>
                <dd className="mt-1 text-body-sm font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>

          <h3 className="eyebrow mt-5">Prodi yang dicari</h3>
          <p className="mt-1.5 text-body-sm text-charcoal">
            {job.allStudyPrograms ? 'Semua prodi' : job.studyPrograms.map((p) => `${p.studyProgram.level} ${p.studyProgram.name}`).join(', ')}
          </p>

          {job.skills.length > 0 && (
            <>
              <h3 className="eyebrow mt-5">Keahlian</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">{job.skills.map((s) => <Chip key={s.skillId}>{s.skill.name}</Chip>)}</div>
            </>
          )}

          <h3 className="eyebrow mt-5">Deskripsi</h3>
          <p className="mt-1.5 whitespace-pre-line text-body-sm text-charcoal">{job.description}</p>

          {job.requirements && (
            <>
              <h3 className="eyebrow mt-5">Persyaratan</h3>
              <p className="mt-1.5 whitespace-pre-line text-body-sm text-charcoal">{job.requirements}</p>
            </>
          )}
        </div>
        <div className="border-t border-hairline-soft p-4">
          <ButtonLink to={job.applicationStatus ? '/lamaran' : `/lowongan/${job.id}`} className="w-full">
            {job.applicationStatus ? 'Lihat lamaran saya' : 'Lihat detail & lamar'}
          </ButtonLink>
        </div>
      </div>
    </aside>
  );
}
