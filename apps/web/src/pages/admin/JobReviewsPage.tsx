import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanyStatus, JobStatus } from '@tracer/shared';
import { useMemo, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { CompanyBadge, JobBadge } from '../../components/status';
import { Button, cx, EmptyState, ErrorState, Field, Loading, Meta, Modal, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap, Textarea } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate, formatDateTime, salaryLabel } from '../../lib/format';
import { employmentTypeLabel, jobStatusLabel, workModeLabel } from '../../lib/labels';
import type { Job } from '../../lib/types';

interface ReviewJob extends Omit<Job, 'company'> {
  company: {
    id: string;
    name: string;
    industry: string | null;
    city: string | null;
    province: string | null;
    status: CompanyStatus;
    contactName: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
  };
  reviewedBy: { name: string } | null;
  _count: { applications: number };
}

type Filter = Exclude<JobStatus, 'draft'> | 'semua';
const FILTERS: Filter[] = ['pending', 'published', 'rejected', 'closed', 'semua'];

/** Admin memverifikasi lowongan perusahaan sebelum tayang di portal alumni dan halaman publik. */
export function JobReviewsPage() {
  const query = useQuery({ queryKey: ['admin-job-reviews'], queryFn: () => get<ReviewJob[]>('/admin/job-reviews') });
  const [filter, setFilter] = useState<Filter>('pending');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const all = useMemo(() => query.data ?? [], [query.data]);
  const count = (f: Filter) => (f === 'semua' ? all.length : all.filter((j) => j.status === f).length);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((j) => (filter === 'semua' || j.status === filter) && (!needle || `${j.title} ${j.company.name}`.toLowerCase().includes(needle)));
  }, [all, filter, q]);
  const open = all.find((j) => j.id === openId) ?? null;

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Verifikasi lowongan">
        Lowongan dari perusahaan baru tayang di portal alumni dan halaman Loker & Rekrutmen setelah Anda setujui. Lowongan tayang yang isinya diubah perusahaan kembali ke antrean ini.
      </PageHeader>

      <div className="mb-3 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter status lowongan" className="flex gap-1 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(filter === f))}
            >
              {f === 'semua' ? 'Semua' : jobStatusLabel[f]}
              <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(filter === f))}>{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="lg:w-80">
          <label htmlFor="cari-lowongan" className="sr-only">Cari lowongan</label>
          <SearchInput id="cari-lowongan" placeholder="Cari posisi atau perusahaan" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {query.isPending ? (
        <Loading what="lowongan" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={filter === 'pending' && !q ? 'Tidak ada lowongan yang menunggu verifikasi' : 'Tidak ada lowongan yang cocok'}>
          {filter === 'pending' && !q ? 'Anda mendapat notifikasi saat perusahaan mengajukan lowongan.' : undefined}
        </EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[960px]">
            <thead>
              <tr>
                <th>Lowongan</th>
                <th>Perusahaan</th>
                <th>Batas lamaran</th>
                <th>Diajukan</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{j.title}</span>
                    <span className="block text-caption text-steel">{[employmentTypeLabel[j.employmentType], workModeLabel[j.workMode], j.city].filter(Boolean).join(' · ')}</span>
                  </th>
                  <td>{j.company.name}</td>
                  <td className={cx('whitespace-nowrap', new Date(j.deadline) < new Date(new Date().toDateString()) && 'text-error')}>{formatDate(j.deadline)}</td>
                  <td className="whitespace-nowrap text-steel">{j.submittedAt ? formatDateTime(j.submittedAt) : '—'}</td>
                  <td><JobBadge status={j.status} /></td>
                  <td className="text-right">
                    <RowActions>
                      <IconButton icon="eye" label={j.status === 'pending' ? 'Tinjau lowongan' : 'Lihat detail'} tone={j.status === 'pending' ? 'primary' : 'neutral'} onClick={() => setOpenId(j.id)} />
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <ReviewModal job={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function ReviewModal({ job: j, onClose }: { job: ReviewJob | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: (d: 'approve' | 'reject') => post(`/admin/job-reviews/${j!.id}/${d}`, { note: note.trim() || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-job-reviews'] });
      close();
    },
  });
  const close = () => {
    setRejecting(false);
    setNote('');
    decide.reset();
    onClose();
  };
  const pending = j?.status === 'pending';

  return (
    <Modal
      open={!!j}
      onClose={close}
      size="lg"
      title={j?.title ?? 'Lowongan'}
      description={j && <span className="inline-flex flex-wrap items-center gap-2"><JobBadge status={j.status} /> {j.company.name}</span>}
      footer={
        pending &&
        (rejecting ? (
          <>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Kembali</Button>
            <Button variant="danger" busy={decide.isPending} disabled={!note.trim()} onClick={() => decide.mutate('reject')}>Tolak lowongan</Button>
          </>
        ) : (
          <>
            <Button variant="danger" onClick={() => setRejecting(true)}>Tolak</Button>
            <Button busy={decide.isPending} onClick={() => decide.mutate('approve')}>Setujui & tayangkan</Button>
          </>
        ))
      }
    >
      {j && (
        <div className="flex flex-col gap-6">
          {rejecting && (
            <Field label="Alasan penolakan" hint="Dikirim ke perusahaan. Mereka bisa memperbaiki lalu mengajukan ulang." required>
              {(p) => <Textarea {...p} autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />}
            </Field>
          )}
          {pending && !rejecting && (
            <p className="text-body-sm text-charcoal">
              Bila disetujui, lowongan langsung tayang dan alumni dari prodi yang dicari mendapat notifikasi (hanya saat tayang pertama kali).
            </p>
          )}
          {j.company.status !== 'approved' && <Notice tone="warn">Perusahaan berstatus non-aktif; lowongan tidak bisa disetujui sampai perusahaan aktif kembali.</Notice>}
          {j.status === 'rejected' && j.reviewNote && <Notice tone="warn" title="Alasan penolakan">{j.reviewNote}</Notice>}
          {decide.error && <Notice tone="error">{(decide.error as Error).message}</Notice>}

          <section>
            <h3 className="eyebrow mb-3">Lowongan</h3>
            <Meta
              items={[
                ['Jenis / mode', `${employmentTypeLabel[j.employmentType] ?? j.employmentType} · ${workModeLabel[j.workMode] ?? j.workMode}`],
                ['Lokasi', [j.city, j.province].filter(Boolean).join(', ')],
                ['Gaji', `${salaryLabel(j.salaryMin, j.salaryMax)}${j.showSalary ? '' : ' (disembunyikan dari pelamar)'}`],
                ['Prodi', j.allStudyPrograms ? 'Semua prodi' : j.studyPrograms.map((p) => `${p.studyProgram.level} ${p.studyProgram.name}`).join(', ')],
                ['IPK minimum', j.minGpa ? String(Number(j.minGpa)) : ''],
                ['Keahlian', j.skills.map((s) => s.skill.name).join(', ')],
                ['Kuota', j.quota ? String(j.quota) : ''],
                ['Batas lamaran', formatDate(j.deadline)],
                ['Pelamar', String(j._count.applications)],
                ['Diputuskan', j.reviewedAt ? `${formatDateTime(j.reviewedAt)}${j.reviewedBy ? ` · ${j.reviewedBy.name}` : ''}` : ''],
              ]}
            />
          </section>
          <section>
            <h3 className="eyebrow mb-2">Deskripsi</h3>
            <p className="whitespace-pre-line text-body-sm text-charcoal">{j.description}</p>
            {j.requirements && (
              <>
                <h3 className="eyebrow mb-2 mt-4">Persyaratan</h3>
                <p className="whitespace-pre-line text-body-sm text-charcoal">{j.requirements}</p>
              </>
            )}
          </section>
          <section>
            <h3 className="eyebrow mb-3">Perusahaan</h3>
            <Meta
              items={[
                ['Nama', <span key="n" className="inline-flex flex-wrap items-center gap-2">{j.company.name} <CompanyBadge status={j.company.status} /></span>],
                ['Bidang', j.company.industry],
                ['Lokasi', [j.company.city, j.company.province].filter(Boolean).join(', ')],
                ['Kontak', [j.company.contactName, j.company.contactPhone, j.company.contactEmail].filter(Boolean).join(' · ')],
              ]}
            />
          </section>
        </div>
      )}
    </Modal>
  );
}
