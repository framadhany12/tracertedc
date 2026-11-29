import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cx, Select } from '../ui';
import { get } from '../../lib/api';
import type { PublicOpportunities, StudyProgramRef } from '../../lib/types';
import { CountStat } from './StatParts';

/**
 * Dua infografis publik: lowongan yang sedang dibuka (bisa difilter per program studi) dan seminar
 * yang akan dilaksanakan. Kartu seminar seluruhnya tautan ke halaman seminar.
 */
export function OpportunityStats({ className }: { className?: string }) {
  const [prodi, setProdi] = useState('');
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const q = useQuery({
    queryKey: ['public-opportunities', prodi],
    queryFn: () => get<PublicOpportunities>(`/public/stats/peluang${prodi ? `?prodi=${encodeURIComponent(prodi)}` : ''}`),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const program = programs.data?.find((p) => String(p.id) === prodi);

  return (
    <div className={cx('grid gap-4 lg:grid-cols-[2fr_1fr]', className)}>
      <section aria-labelledby="loker-dibuka" className="rounded-xl border border-hairline bg-panel p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 id="loker-dibuka" className="text-body-md font-semibold text-ink">Lowongan & rekrutmen alumni</h3>
            <p className="mt-1 text-caption text-steel">
              {program ? `Lulusan ${program.level} ${program.name}; lowongan termasuk yang terbuka untuk semua prodi.` : 'Semua program studi, dari perusahaan terverifikasi.'}
            </p>
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="peluang-prodi" className="mb-1.5 block text-body-sm font-medium text-ink">Program studi</label>
            <Select id="peluang-prodi" value={prodi} onChange={(e) => setProdi(e.target.value)}>
              <option value="">Semua program studi</option>
              {programs.data?.map((p) => <option key={p.id} value={p.id}>{p.level} {p.name}</option>)}
            </Select>
          </div>
        </div>
        <dl className={cx('mt-5 grid grid-cols-1 gap-6 transition-opacity sm:grid-cols-3', q.isFetching && 'opacity-70')}>
          <CountStat value={d ? d.openJobs : null} label="Lowongan sedang dibuka" tone="brand" />
          <CountStat value={d ? d.alumniApplied : null} label="Alumni telah melamar" hint="Pernah melamar lewat portal." />
          <CountStat value={d ? d.alumniInvited : null} label="Alumni diundang perusahaan" hint="Pernah diundang melamar." />
        </dl>
        <Link to="/loker" className="mt-4 inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4 lg:min-h-8">
          Lihat lowongan
        </Link>
      </section>

      <Link
        to="/seminar"
        aria-label={d ? `${d.upcomingSeminars} seminar akan dilaksanakan. Buka halaman seminar.` : 'Buka halaman seminar'}
        className="group flex flex-col justify-between gap-3 rounded-xl border border-hairline bg-panel p-5 transition-colors hover:border-brand hover:bg-surface-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:p-6"
      >
        <CountStat value={d ? d.upcomingSeminars : null} label="Seminar akan dilaksanakan" hint="Seminar dan webinar yang belum dimulai." />
        <span aria-hidden className="text-body-sm font-medium text-brand-strong group-hover:underline group-hover:underline-offset-4">Lihat jadwal seminar →</span>
      </Link>
    </div>
  );
}
