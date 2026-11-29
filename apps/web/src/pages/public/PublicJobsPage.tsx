import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, ButtonLink, EmptyState, ErrorState, Loading, SearchInput, Select } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, salaryLabel } from '../../lib/format';
import { employmentTypeLabel, workModeLabel } from '../../lib/labels';
import type { PublicJob, PublicJobGroup, StudyProgramRef } from '../../lib/types';
import { PublicLayout } from './PublicLayout';

const programName = (p: StudyProgramRef) => `${p.level} ${p.name}`;

export function PublicJobsPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const prodi = params.get('prodi') ?? '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);

  // Tunda pencarian teks agar tidak memanggil API di tiap ketukan.
  useEffect(() => {
    const t = setTimeout(() => {
      if (text.trim() === q) return;
      const next = new URLSearchParams(params);
      if (text.trim()) next.set('q', text.trim());
      else next.delete('q');
      setParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(t);
  }, [text, q, params, setParams]);

  const query = useQuery({
    queryKey: ['public-jobs', q, prodi],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (prodi) sp.set('prodi', prodi);
      return get<PublicJobGroup[]>(`/public/jobs${sp.size ? `?${sp}` : ''}`);
    },
    placeholderData: keepPreviousData,
  });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const { hash } = useLocation();
  // Tautan langsung /loker#loker-<id>: gulir ke lowongan setelah data termuat.
  useEffect(() => {
    if (hash && query.data) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, query.data]);
  const totalJobs = useMemo(() => (query.data ?? []).reduce((n, g) => n + g.jobs.length, 0), [query.data]);

  return (
    <PublicLayout>
      <section className="hero-sky">
        <div className="mx-auto max-w-[1200px] px-4 pb-10 pt-12 sm:px-6 lg:pt-16">
          <p className="text-body-sm font-medium text-brand-deep">Loker & Rekrutmen</p>
          <h1 className="mt-3 max-w-[760px] text-[30px] font-semibold leading-[1.15] tracking-[-0.8px] text-ink sm:text-[40px]">
            Lowongan dari perusahaan mitra Politeknik TEDC
          </h1>
          <p className="mt-3 max-w-[640px] text-body-md text-charcoal">
            Semua perusahaan di sini sudah diverifikasi admin kampus. Siapa saja bisa melihat; untuk melamar, alumni masuk ke akun tracer study dulu.
          </p>

          <div className="mt-8 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <label htmlFor="cari-loker" className="sr-only">Cari posisi, perusahaan, atau bidang</label>
              <SearchInput id="cari-loker" placeholder="Cari posisi, perusahaan, atau bidang" value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <div className="sm:w-72">
              <label htmlFor="filter-prodi" className="sr-only">Filter lulusan prodi</label>
              <Select
                id="filter-prodi"
                value={prodi}
                onChange={(e) => {
                  const next = new URLSearchParams(params);
                  if (e.target.value) next.set('prodi', e.target.value);
                  else next.delete('prodi');
                  setParams(next, { replace: true });
                }}
              >
                <option value="">Semua lulusan prodi</option>
                {programs.data?.map((p) => (
                  <option key={p.id} value={p.id}>{programName(p)}</option>
                ))}
              </Select>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-4 pb-20 pt-8 sm:px-6">
        {query.isPending ? (
          <Loading what="lowongan" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => query.refetch()} />
        ) : !query.data.length ? (
          <EmptyState
            title={q || prodi ? 'Tidak ada lowongan yang cocok' : 'Belum ada lowongan yang tayang'}
            action={!q && !prodi ? <ButtonLink to="/daftar-perusahaan" variant="secondary">Daftarkan perusahaan Anda</ButtonLink> : undefined}
          >
            {q || prodi ? 'Coba kata kunci lain atau pilih semua prodi.' : 'Lowongan baru tampil di sini begitu perusahaan mitra menayangkannya.'}
          </EmptyState>
        ) : (
          <>
            <p className={query.isFetching ? 'text-body-sm text-steel opacity-70' : 'text-body-sm text-steel'} aria-live="polite">
              {totalJobs} lowongan dari {query.data.length} perusahaan
            </p>
            <ul className="mt-4 grid gap-6 lg:grid-cols-2">
              {query.data.map((g) => (
                <li key={g.company.id}>
                  <CompanyCard group={g} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </PublicLayout>
  );
}

function CompanyCard({ group: { company: c, jobs } }: { group: PublicJobGroup }) {
  // Lulusan yang dicari: gabungan peminatan prodi perusahaan dan prodi di tiap lowongan.
  const graduates = useMemo(() => {
    const map = new Map<string, StudyProgramRef>();
    c.studyPrograms.forEach(({ studyProgram: p }) => map.set(p.id, p));
    jobs.forEach((j) => j.studyPrograms.forEach(({ studyProgram: p }) => map.set(p.id, p)));
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [c, jobs]);
  const openToAll = jobs.some((j) => j.allStudyPrograms);

  return (
    <article className="flex h-full flex-col rounded-xl border border-hairline bg-panel" aria-labelledby={`co-${c.id}`}>
      <header className="flex items-start gap-4 border-b border-hairline-soft p-5">
        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-body-lg font-semibold text-brand-deep">
          {c.name.replace(/^(PT|CV|UD)\.?\s+/i, '').charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h2 id={`co-${c.id}`} className="text-h5 text-ink">{c.name}</h2>
          <p className="mt-0.5 text-body-sm text-steel">{[c.city, c.province].filter(Boolean).join(', ') || 'Lokasi belum diisi'}</p>
        </div>
      </header>

      <dl className="grid gap-3 p-5 text-body-sm">
        <div>
          <dt className="text-caption font-medium uppercase tracking-wide text-steel">Bidang</dt>
          <dd className="mt-1 text-ink">{c.industry ?? 'Belum diisi'}</dd>
        </div>
        <div>
          <dt className="text-caption font-medium uppercase tracking-wide text-steel">Lulusan yang dicari</dt>
          <dd className="mt-1.5 flex flex-wrap gap-1.5">
            {openToAll && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-caption font-medium text-brand-deep">Semua prodi</span>}
            {graduates.map((p) => (
              <span key={p.id} className="rounded-full border border-hairline px-2.5 py-0.5 text-caption text-ink">{programName(p)}</span>
            ))}
            {!openToAll && !graduates.length && <span className="text-steel">Belum ditentukan</span>}
          </dd>
        </div>
      </dl>

      <ul className="mt-auto flex flex-col divide-y divide-hairline-soft border-t border-hairline-soft">
        {jobs.map((j) => (
          <li key={j.id}>
            <JobRow job={j} />
          </li>
        ))}
      </ul>
    </article>
  );
}

function JobRow({ job: j }: { job: PublicJob }) {
  const [open, setOpen] = useState(false);
  const salary = j.showSalary && (j.salaryMin || j.salaryMax) ? salaryLabel(j.salaryMin, j.salaryMax) : '';
  return (
    // id dipakai tautan langsung dari laman admin (/loker#loker-<id>); :target menyorotnya.
    <div id={`loker-${j.id}`} className="scroll-mt-24 p-5 target:bg-brand-soft">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-body-md font-semibold text-ink">{j.title}</h3>
          <p className="mt-1 text-caption text-steel">
            {[employmentTypeLabel[j.employmentType] ?? j.employmentType, workModeLabel[j.workMode] ?? j.workMode, j.city].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 text-caption text-steel">
            Lamar sebelum <span className="font-medium text-ink">{formatDate(j.deadline)}</span>
            {salary && <> · {salary}</>}
          </p>
          {!j.allStudyPrograms && j.studyPrograms.length > 0 && (
            <p className="mt-1 text-caption text-steel">Untuk lulusan {j.studyPrograms.map((p) => programName(p.studyProgram)).join(', ')}</p>
          )}
        </div>
        <ApplyButton jobId={j.id} />
      </div>
      <button
        type="button"
        className="mt-2 inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4 lg:min-h-9"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Sembunyikan ringkasan' : 'Lihat ringkasan'}
      </button>
      {open && <p className="mt-1 whitespace-pre-line text-body-sm text-charcoal">{j.description}</p>}
    </div>
  );
}

/** Melamar selalu lewat akun alumni: tamu diarahkan masuk, lalu kembali ke detail lowongan. */
function ApplyButton({ jobId }: { jobId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const target = `/lowongan/${jobId}`;
  if (user && user.role !== 'alumni') {
    return <p className="max-w-[180px] text-caption text-steel sm:text-right">Lamaran hanya untuk akun alumni.</p>;
  }
  return (
    <Button
      className="shrink-0"
      aria-label={user ? 'Lamar lowongan ini' : 'Masuk untuk melamar lowongan ini'}
      onClick={() => (user ? navigate(target) : navigate('/masuk', { state: { from: target } }))}
    >
      Apply
    </Button>
  );
}
