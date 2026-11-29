import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { ProgressSection, YearSelect, yearText } from '../../components/stats/ProgressSection';
import { OpportunityStats } from '../../components/stats/OpportunityStats';
import { CountStat } from '../../components/stats/StatParts';
import { ErrorState, Loading } from '../../components/ui';
import { get } from '../../lib/api';
import type { PublicStats } from '../../lib/types';
import { PublicLayout } from './PublicLayout';

export const publicStatsQuery = (tahun: string) => ({
  queryKey: ['public-stats', tahun],
  queryFn: () => get<PublicStats>(`/public/stats?tahun=${encodeURIComponent(tahun)}`),
});

export function PublicStatsPage() {
  const [params, setParams] = useSearchParams();
  const tahun = params.get('tahun') ?? 'semua';
  const q = useQuery({ ...publicStatsQuery(tahun), placeholderData: keepPreviousData });
  const d = q.data;

  return (
    <PublicLayout>
      <section className="hero-sky">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 pb-10 pt-12 sm:px-6 md:flex-row md:items-end md:justify-between lg:pt-16">
          <div className="max-w-[640px]">
            <p className="text-body-sm font-medium text-brand-deep">Statistik tracer study</p>
            <h1 className="mt-3 text-[30px] font-semibold leading-[1.15] tracking-[-0.8px] text-ink sm:text-[40px]">
              Progres pengisian, {d ? yearText(d.year) : 'semua angkatan'}
            </h1>
            <p className="mt-3 text-body-md text-charcoal">Angka gabungan seluruh program studi Politeknik TEDC. Tidak ada data pribadi yang ditampilkan.</p>
          </div>
          {d && <YearSelect years={d.years} value={d.year} onChange={(v) => setParams({ tahun: v })} />}
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6">
        {q.isPending ? (
          <div className="mt-8"><Loading what="statistik" /></div>
        ) : q.isError ? (
          <div className="mt-8"><ErrorState error={q.error} retry={() => q.refetch()} /></div>
        ) : d && (
          <div className={q.isFetching ? 'opacity-70 transition-opacity' : undefined}>
            <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
              <CountStat variant="tile" value={d.alumni} label="Alumni terdata" hint={`${d.studyPrograms} program studi`} />
              <CountStat variant="tile" value={d.respondents} label="Sudah mengisi" tone="brand" />
              <CountStat variant="tile" value={d.responseRate} suffix="%" label="Tingkat respons" />
              <CountStat variant="tile" value={d.partnerCompanies} label="Perusahaan mitra terverifikasi" hint="Semua tahun" />
            </div>
            <h2 className="mt-12 text-h4">Lowongan & seminar</h2>
            <OpportunityStats className="mt-4" />
            <h2 className="mt-12 text-h4">Per program studi</h2>
            <ProgressSection progress={d.progress} />
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
