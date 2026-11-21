import type { ApplicationStatus } from '@tracer/shared';
import { Link } from 'react-router-dom';
import { applicationStatusLabel } from '../../lib/labels';
import type { EmployerJob } from '../../lib/types';
import { buildStageBoard } from './stageColumns';

/** Jumlah pelamar tiap tahap seleksi dari `applicationCounts` yang sudah dimuat halaman, tanpa panggilan API baru. */
export function StageBoard({ jobs, stages }: { jobs: EmployerJob[]; stages: readonly ApplicationStatus[] }) {
  const board = buildStageBoard(jobs, stages);
  return (
    <section aria-labelledby="papan-tahap" className="mt-6">
      <h2 id="papan-tahap" className="text-h5">
        Pelamar per tahap
      </h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {board.map((col) => (
          <div key={col.status} className="rounded-xl border border-hairline bg-panel p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-body-md font-semibold text-ink">{applicationStatusLabel[col.status]}</h3>
              <span className="text-h5 tabular-nums text-ink">{col.total}</span>
            </div>
            {col.jobs.length ? (
              <ul className="mt-3 flex flex-col gap-1">
                {col.jobs.map((j) => (
                  <li key={j.id}>
                    <Link to={`/rekrutmen/lowongan/${j.id}`} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-body-sm text-charcoal transition-colors hover:bg-surface hover:text-ink">
                      <span className="truncate">{j.title}</span>
                      <span className="font-medium tabular-nums text-ink">{j.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-body-sm text-steel">Belum ada pelamar pada tahap ini.</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
