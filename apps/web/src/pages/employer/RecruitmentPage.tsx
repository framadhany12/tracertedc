import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApplicationStatus } from '@tracer/shared';
import { useMemo, useState } from 'react';
import { CompanyLocked, JobBadge } from '../../components/status';
import { IconButton, IconLink, RowActions } from '../../components/IconButton';
import { CountStat } from '../../components/stats/StatParts';
import { Button, ButtonLink, cx, EmptyState, ErrorState, Loading, Modal, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { applicationStatusLabel, employmentTypeLabel, workModeLabel } from '../../lib/labels';
import type { EmployerJob } from '../../lib/types';
import { StageBoard } from './StageBoard';

const funnel: ApplicationStatus[] = ['applied', 'reviewed', 'interview', 'hired'];
type Filter = 'semua' | 'published' | 'pending' | 'rejected' | 'draft' | 'closed';
const FILTERS: [Filter, string][] = [
  ['semua', 'Semua'],
  ['published', 'Tayang'],
  ['pending', 'Menunggu verifikasi'],
  ['rejected', 'Ditolak'],
  ['draft', 'Draf'],
  ['closed', 'Ditutup'],
];

export function RecruitmentPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const jobs = useQuery({ queryKey: ['employer-jobs'], queryFn: () => get<EmployerJob[]>('/employer/jobs') });
  const [filter, setFilter] = useState<Filter>('semua');
  const [q, setQ] = useState('');
  const [closing, setClosing] = useState<EmployerJob | null>(null);
  const action = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: 'publish' | 'close' }) => post(`/employer/jobs/${id}/${kind}`),
    onSuccess: () => {
      setClosing(null);
      queryClient.invalidateQueries({ queryKey: ['employer-jobs'] });
    },
  });

  const all = jobs.data ?? [];
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((j) => (filter === 'semua' || j.status === filter) && (!needle || j.title.toLowerCase().includes(needle)));
  }, [all, filter, q]);

  if (jobs.error instanceof ApiError && jobs.error.code === 'COMPANY_NOT_APPROVED') return <CompanyLocked status={user?.companyStatus ?? null} />;
  if (jobs.isPending) return <Loading what="lowongan" />;
  if (jobs.isError) return <ErrorState error={jobs.error} retry={() => jobs.refetch()} />;

  const sum = (s: ApplicationStatus) => all.reduce((t, j) => t + (j.applicationCounts[s] ?? 0), 0);
  const totalApplicants = all.reduce((t, j) => t + Object.values(j.applicationCounts).reduce((a, b) => a + (b ?? 0), 0), 0);

  return (
    <>
      <PageHeader eyebrow="Rekrutmen" title="Lowongan & pelamar" actions={<ButtonLink to="/rekrutmen/lowongan-baru">Pasang lowongan</ButtonLink>}>
        Lowongan tayang setelah diverifikasi admin kampus. Pelamar baru menunggu ditinjau; membuka detail pelamar otomatis menandainya sudah ditinjau.
      </PageHeader>
      {all.some((j) => j.status === 'pending') && (
        <div className="mb-4">
          <Notice tone="info" title={`${all.filter((j) => j.status === 'pending').length} lowongan menunggu verifikasi admin`}>
            Anda mendapat notifikasi saat lowongan disetujui atau perlu diperbaiki.
          </Notice>
        </div>
      )}

      {!all.length ? (
        <EmptyState title="Belum ada lowongan" action={<ButtonLink to="/rekrutmen/lowongan-baru">Pasang lowongan pertama</ButtonLink>}>
          Lowongan tampil ke alumni yang sudah menyelesaikan tracer study.
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <CountStat variant="focus" value={all.filter((j) => j.status === 'published').length} label="Lowongan tayang" hint={`Dari ${all.length} lowongan`} />
            <CountStat variant="tile" value={totalApplicants} label="Total pelamar" />
            <CountStat variant="tile" value={sum('applied')} label="Menunggu ditinjau" />
            <CountStat variant="tile" value={sum('hired')} label="Diterima" />
          </div>

          <StageBoard jobs={all} stages={funnel} />

          {action.error && <div className="mt-4"><Notice tone="error">{(action.error as Error).message}</Notice></div>}

          <div className="mb-3 mt-6 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center lg:justify-between">
            <div role="group" aria-label="Filter status lowongan" className="flex gap-1 overflow-x-auto">
              {FILTERS.map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(filter === f))}
                >
                  {label}
                  <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(filter === f))}>
                    {f === 'semua' ? all.length : all.filter((j) => j.status === f).length}
                  </span>
                </button>
              ))}
            </div>
            <div className="lg:w-80">
              <label htmlFor="cari-lowongan" className="sr-only">Cari lowongan</label>
              <SearchInput id="cari-lowongan" placeholder="Cari judul lowongan" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>

          {!rows.length ? (
            <EmptyState title="Tidak ada lowongan yang cocok">Ubah filter status atau kata kunci.</EmptyState>
          ) : (
            <TableWrap>
              <table className="data-table min-w-[1000px]">
                <thead>
                  <tr>
                    <th>Lowongan</th>
                    <th>Status</th>
                    <th>Batas lamaran</th>
                    {funnel.map((s) => <th key={s} className="text-right">{applicationStatusLabel[s]}</th>)}
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((j) => (
                    <tr key={j.id}>
                      <th scope="row" className="font-normal">
                        <span className="block font-medium text-ink">{j.title}</span>
                        <span className="block text-caption text-steel">{[employmentTypeLabel[j.employmentType], workModeLabel[j.workMode], j.city].filter(Boolean).join(' · ')}</span>
                        {j.status === 'rejected' && j.reviewNote && <span className="mt-1 block text-caption text-error">Ditolak admin: {j.reviewNote}</span>}
                        {j.status === 'pending' && <span className="mt-1 block text-caption text-steel">Tayang setelah disetujui admin kampus.</span>}
                      </th>
                      <td><JobBadge status={j.status} /></td>
                      <td className="whitespace-nowrap text-charcoal">{formatDate(j.deadline)}</td>
                      {funnel.map((s) => (
                        <td key={s} className={cx('text-right tabular-nums', s === 'applied' && j.applicationCounts.applied ? 'font-semibold text-brand-strong' : 'text-charcoal')}>
                          {j.applicationCounts[s] ?? 0}
                        </td>
                      ))}
                      <td className="text-right">
                        <RowActions>
                          <IconLink to={`/rekrutmen/lowongan/${j.id}`} icon="users" label="Lihat pelamar" tone={j.applicationCounts.applied ? 'primary' : 'neutral'} />
                          <IconLink to={`/rekrutmen/lowongan/${j.id}/ubah`} icon="pencil" label="Ubah lowongan" />
                          {j.status === 'published' ? (
                            <IconButton icon="stop" label="Tutup lowongan" tone="danger" onClick={() => { action.reset(); setClosing(j); }} />
                          ) : j.status !== 'pending' && j.closedReason !== 'company_suspended' ? (
                            // Semua penayangan oleh perusahaan lewat verifikasi admin dulu.
                            <IconButton
                              icon="send"
                              label={j.status === 'draft' ? 'Ajukan tayang' : j.status === 'rejected' ? 'Ajukan ulang' : 'Ajukan buka lagi'}
                              busy={action.isPending && action.variables?.id === j.id}
                              onClick={() => action.mutate({ id: j.id, kind: 'publish' })}
                            />
                          ) : null}
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </>
      )}

      <Modal
        open={!!closing}
        onClose={() => setClosing(null)}
        title="Tutup lowongan?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosing(null)}>Batal</Button>
            <Button variant="danger" busy={action.isPending} onClick={() => closing && action.mutate({ id: closing.id, kind: 'close' })}>Tutup lowongan</Button>
          </>
        }
      >
        {closing && (
          <p className="text-body-md text-charcoal">
            <span className="font-medium text-ink">{closing.title}</span> tidak lagi tampil ke alumni dan tidak bisa dilamar. Pelamar yang sudah masuk tetap bisa Anda proses, dan lowongan bisa dibuka lagi nanti.
          </p>
        )}
      </Modal>
    </>
  );
}
