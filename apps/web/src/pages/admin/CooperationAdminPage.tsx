import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { CompanyBadge, CooperationBadge } from '../../components/status';
import { Button, cx, EmptyState, ErrorState, Field, Loading, Meta, Modal, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap, Textarea } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { cooperationStatusLabel, cooperationTypesText } from '../../lib/labels';
import type { AdminCooperationRequest, CooperationStatus } from '../../lib/types';

type Filter = CooperationStatus | 'semua';
const FILTERS: Filter[] = ['submitted', 'in_review', 'accepted', 'rejected', 'cancelled', 'semua'];
type Decision = 'in_review' | 'accepted' | 'rejected';
const DECISION_LABEL: Record<Decision, string> = { in_review: 'Tandai ditinjau', accepted: 'Terima', rejected: 'Tolak' };

export function CooperationAdminPage() {
  const query = useQuery({ queryKey: ['admin-cooperation'], queryFn: () => get<AdminCooperationRequest[]>('/admin/cooperation') });
  const [filter, setFilter] = useState<Filter>('submitted');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const all = query.data ?? [];
  const count = (f: Filter) => (f === 'semua' ? all.length : all.filter((r) => r.status === f).length);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(
      (r) =>
        (filter === 'semua' || r.status === filter) &&
        (!needle || [r.title, r.company.name, r.company.contactName, cooperationTypesText(r.types)].filter(Boolean).join(' ').toLowerCase().includes(needle)),
    );
  }, [all, filter, q]);
  const open = all.find((r) => r.id === openId) ?? null;

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Pengajuan kerja sama">
        Pengajuan dari perusahaan terverifikasi. Penolakan wajib disertai alasan yang terlihat oleh perusahaan.
      </PageHeader>

      <div className="mb-3 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter status" className="flex gap-1 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(filter === f))}
            >
              {f === 'semua' ? 'Semua' : cooperationStatusLabel[f]}
              <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(filter === f))}>{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="lg:w-80">
          <label htmlFor="cari-kerja-sama" className="sr-only">Cari pengajuan</label>
          <SearchInput id="cari-kerja-sama" placeholder="Cari judul, perusahaan, atau kontak" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {query.isPending ? (
        <Loading what="pengajuan kerja sama" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={q ? `Tidak ada pengajuan yang cocok dengan "${q}"` : filter === 'submitted' ? 'Tidak ada pengajuan baru' : 'Tidak ada pengajuan di status ini'}>
          {filter === 'submitted' && !q ? 'Anda mendapat notifikasi saat perusahaan mengajukan kerja sama.' : undefined}
        </EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[900px]">
            <thead>
              <tr>
                <th>Pengajuan</th>
                <th>Perusahaan</th>
                <th>Kontak</th>
                <th>Status</th>
                <th>Diajukan</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{r.title}</span>
                    <span className="block text-caption text-steel">{cooperationTypesText(r.types)}</span>
                  </th>
                  <td>
                    <span className="block text-ink">{r.company.name}</span>
                    <span className="block text-caption text-steel">{[r.company.city, r.company.province].filter(Boolean).join(', ') || '—'}</span>
                  </td>
                  <td>
                    <span className="block text-ink">{r.company.contactName ?? '—'}</span>
                    <span className="block text-caption text-steel">{r.company.contactPhone ?? r.company.contactEmail ?? ''}</span>
                  </td>
                  <td><CooperationBadge status={r.status} /></td>
                  <td className="whitespace-nowrap text-steel">{formatDate(r.createdAt)}</td>
                  <td className="text-right">
                    <RowActions>
                      <IconButton
                        icon="eye"
                        label={r.status === 'submitted' || r.status === 'in_review' ? 'Tinjau pengajuan' : 'Lihat detail'}
                        tone={r.status === 'submitted' ? 'primary' : 'neutral'}
                        onClick={() => setOpenId(r.id)}
                      />
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <CooperationDetail request={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function CooperationDetail({ request: r, onClose }: { request: AdminCooperationRequest | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Decision | null>(null);
  const [note, setNote] = useState('');
  const act = useMutation({
    mutationFn: (status: Decision) => post(`/admin/cooperation/${r!.id}/decision`, { status, note: note.trim() || undefined }),
    onSuccess: () => {
      setPending(null);
      setNote('');
      queryClient.invalidateQueries({ queryKey: ['admin-cooperation'] });
    },
  });
  const close = () => {
    setPending(null);
    setNote('');
    act.reset();
    onClose();
  };
  const actions: Decision[] = !r ? [] : r.status === 'submitted' ? ['in_review', 'accepted', 'rejected'] : r.status === 'in_review' ? ['accepted', 'rejected'] : [];
  const needsNote = pending === 'rejected';
  const c = r?.company;

  return (
    <Modal
      open={!!r}
      onClose={close}
      size="lg"
      title={r?.title ?? 'Pengajuan kerja sama'}
      description={r && <span className="inline-flex flex-wrap items-center gap-2"><CooperationBadge status={r.status} /> {cooperationTypesText(r.types)} · diajukan {formatDate(r.createdAt)}</span>}
      footer={
        r &&
        actions.length > 0 &&
        (pending ? (
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Batal</Button>
            <Button variant={pending === 'rejected' ? 'danger' : 'primary'} busy={act.isPending} disabled={needsNote && !note.trim()} onClick={() => act.mutate(pending)}>
              {DECISION_LABEL[pending]}
            </Button>
          </>
        ) : (
          actions.map((a) => (
            <Button key={a} variant={a === 'rejected' ? 'danger' : a === 'accepted' ? 'primary' : 'secondary'} onClick={() => setPending(a)}>
              {DECISION_LABEL[a]}
            </Button>
          ))
        ))
      }
    >
      {r && c && (
        <div className="flex flex-col gap-6">
          {pending && (
            <div className="rounded-lg border border-hairline bg-surface-soft p-4">
              <Field
                label={pending === 'rejected' ? 'Alasan penolakan' : 'Catatan untuk perusahaan'}
                hint={pending === 'rejected' ? 'Wajib. Dikirim ke perusahaan.' : 'Opsional. Contoh: jadwal rapat lanjutan atau langkah berikutnya.'}
                required={needsNote}
              >
                {(p) => <Textarea {...p} autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />}
              </Field>
              {act.error && <div className="mt-3"><Notice tone="error">{(act.error as Error).message}</Notice></div>}
            </div>
          )}

          <section>
            <h3 className="eyebrow mb-3">Rencana</h3>
            <p className="whitespace-pre-line text-body-sm text-charcoal">{r.description}</p>
            <div className="mt-4">
              <Meta
                items={[
                  ['Rencana mulai', r.proposedStartDate ? formatDate(r.proposedStartDate) : ''],
                  ['Prodi terkait', r.studyPrograms.map((p) => `${p.studyProgram.level} ${p.studyProgram.name}`).join(', ')],
                  ['Diajukan oleh', `${r.submittedBy.name}${r.submittedBy.email ? ` (${r.submittedBy.email})` : ''}`],
                ]}
              />
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">Perusahaan & korespondensi</h3>
            <Meta
              items={[
                ['Perusahaan', <span key="c" className="inline-flex flex-wrap items-center gap-2">{c.name} <CompanyBadge status={c.status} /></span>],
                ['Bidang', c.industry],
                ['Lokasi', [c.city, c.province].filter(Boolean).join(', ')],
                ['Nama kontak', [c.contactName, c.contactPosition].filter(Boolean).join(' · ')],
                ['Telepon', c.contactPhone],
                ['Email', c.contactEmail],
              ]}
            />
          </section>

          {r.responseNote && (
            <Notice tone={r.status === 'rejected' ? 'error' : 'info'} title="Catatan terakhir ke perusahaan">
              {r.responseNote}
              {r.reviewedAt && <span className="mt-1 block text-caption text-steel">{formatDateTime(r.reviewedAt)}{r.reviewedBy ? ` · ${r.reviewedBy.name}` : ''}</span>}
            </Notice>
          )}
        </div>
      )}
    </Modal>
  );
}
