import { useQuery } from '@tanstack/react-query';
import type { ApplicationStatus } from '@tracer/shared';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IconLink, RowActions } from '../../components/IconButton';
import { WhatsappAction } from '../../components/WhatsappAction';
import { ApplicationBadge, JobBadge } from '../../components/status';
import { Badge, ButtonLink, cx, EmptyState, ErrorState, Loading, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap } from '../../components/ui';
import { get } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { applicationStatusLabel } from '../../lib/labels';
import type { Applicant, Job } from '../../lib/types';

const tabs: (ApplicationStatus | 'all')[] = ['applied', 'reviewed', 'interview', 'hired', 'rejected', 'withdrawn', 'all'];

export function ApplicantsPage() {
  const { id } = useParams();
  const [tab, setTab] = useState<ApplicationStatus | 'all'>('applied');
  const [q, setQ] = useState('');
  const job = useQuery({ queryKey: ['employer-job', id], queryFn: () => get<Job>(`/employer/jobs/${id}`) });
  const applicants = useQuery({ queryKey: ['applicants', id], queryFn: () => get<Applicant[]>(`/employer/jobs/${id}/applications`) });

  const all = applicants.data ?? [];
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((a) => (tab === 'all' || a.status === tab) && (!needle || `${a.alumni.name} ${a.alumni.headline ?? ''}`.toLowerCase().includes(needle)));
  }, [all, tab, q]);

  if (job.isPending || applicants.isPending) return <Loading what="pelamar" />;
  if (job.isError) return <ErrorState error={job.error} retry={() => job.refetch()} />;
  if (applicants.isError) return <ErrorState error={applicants.error} retry={() => applicants.refetch()} />;

  const count = (s: ApplicationStatus | 'all') => (s === 'all' ? all.length : all.filter((a) => a.status === s).length);

  return (
    <>
      <Link to="/rekrutmen" className="inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline-offset-4 hover:underline">
        ← Semua lowongan
      </Link>
      <PageHeader
        eyebrow="Pelamar"
        title={job.data.title}
        actions={
          <>
            <JobBadge status={job.data.status} />
            <ButtonLink to={`/rekrutmen/lowongan/${id}/ubah`} variant="secondary">Ubah lowongan</ButtonLink>
          </>
        }
      >
        Batas lamaran {formatDate(job.data.deadline)}{job.data.quota ? ` · kuota ${job.data.quota} orang` : ''}.
      </PageHeader>

      <div className="mb-3 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 xl:flex-row xl:items-center xl:justify-between">
        <div role="group" aria-label="Filter tahap seleksi" className="flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(tab === t))}
            >
              {t === 'all' ? 'Semua' : applicationStatusLabel[t]}
              <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(tab === t))}>{count(t)}</span>
            </button>
          ))}
        </div>
        <div className="xl:w-72">
          <label htmlFor="cari-pelamar" className="sr-only">Cari pelamar</label>
          <SearchInput id="cari-pelamar" placeholder="Cari nama pelamar" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {!shown.length ? (
        <EmptyState title={q ? `Tidak ada pelamar yang cocok dengan "${q}"` : tab === 'applied' ? 'Tidak ada pelamar baru' : 'Belum ada pelamar di tahap ini'}>
          {tab === 'applied' && !q ? 'Pelamar baru muncul di sini. Anda juga mendapat notifikasi setiap ada lamaran masuk.' : undefined}
        </EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[960px]">
            <thead>
              <tr>
                <th>Pelamar</th>
                <th>Jurusan</th>
                <th className="text-right">Lulus</th>
                <th className="text-right">IPK</th>
                <th>Kualifikasi</th>
                <th>Tahap</th>
                <th>Melamar</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{a.alumni.name}</span>
                    {a.alumni.headline && <span className="block max-w-[280px] truncate text-caption text-steel">{a.alumni.headline}</span>}
                  </th>
                  <td className="text-charcoal">{a.alumni.studyProgram.level} {a.alumni.studyProgram.name}</td>
                  <td className="text-right tabular-nums">{a.alumni.graduationYear}</td>
                  <td className="text-right tabular-nums">{a.alumni.gpa ? Number(a.alumni.gpa).toFixed(2) : '—'}</td>
                  <td>{a.meetsRequirements ? <Badge tone="success">Sesuai</Badge> : <Badge tone="warn">Di luar kualifikasi</Badge>}</td>
                  <td><ApplicationBadge status={a.status} /></td>
                  <td className="whitespace-nowrap text-steel">{formatDate(a.createdAt)}</td>
                  <td className="text-right">
                    <RowActions>
                      <WhatsappAction name={a.alumni.name} phone={a.alumni.phone} message={`Halo ${a.alumni.name}, kami dari tim rekrutmen terkait lamaran Anda untuk lowongan ${job.data?.title ?? ''}.`} />
                      <IconLink to={`/rekrutmen/lamaran/${a.id}`} icon="eye" label={a.status === 'applied' ? 'Tinjau lamaran' : 'Buka lamaran'} tone={a.status === 'applied' ? 'primary' : 'neutral'} />
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </>
  );
}
