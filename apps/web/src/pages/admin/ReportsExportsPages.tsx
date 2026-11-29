import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { Badge, Button, Card, cx, EmptyState, ErrorState, Field, Loading, Notice, PageHeader, Select, TableWrap } from '../../components/ui';
import { get, openSigned, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { StudyProgramRef, TracerPeriod } from '../../lib/types';

// ---------------------------------------------------------------- laporan pesan (E5)

interface MessageReport {
  id: string;
  reason: string;
  status: 'open' | 'reviewed' | 'actioned';
  createdAt: string;
  reportedBy: { name: string; role: string };
  reviewedBy: { name: string } | null;
  message: { id: string; body: string | null; createdAt: string; sender: { name: string; role: string }; conversation: { id: string; company: { name: string }; alumni: { name: string } } };
}

const reportStatus = { open: 'Baru', reviewed: 'Ditinjau', actioned: 'Ditindak' } as const;

export function MessageReportsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'open' | 'reviewed' | 'actioned'>('open');
  const list = useQuery({ queryKey: ['message-reports', status], queryFn: () => get<MessageReport[]>(`/admin/message-reports?status=${status}`) });
  const resolve = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'reviewed' | 'actioned' }) => post(`/admin/message-reports/${id}/resolve`, { action }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['message-reports'] }),
  });

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Laporan pesan">
        Pesan chat yang dilaporkan alumni atau perusahaan. Menindak laporan membekukan percakapannya menjadi hanya-baca.
      </PageHeader>
      <div role="group" aria-label="Filter status" className="mb-6 flex gap-1 relative overflow-x-auto border-b border-hairline">
        {(Object.keys(reportStatus) as (keyof typeof reportStatus)[]).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={cx('min-h-11 shrink-0 border-b-2 px-4 text-body-sm', status === s ? 'border-ink font-medium text-ink' : 'border-transparent text-steel hover:text-ink')}>
            {reportStatus[s]}
          </button>
        ))}
      </div>
      {resolve.error && <div className="mb-4"><Notice tone="error">{(resolve.error as Error).message}</Notice></div>}
      {list.isPending ? (
        <Loading what="laporan" />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState title={status === 'open' ? 'Tidak ada laporan baru' : 'Belum ada laporan di status ini'} />
      ) : (
        <ul className="flex flex-col gap-4">
          {list.data.map((r) => (
            <li key={r.id}>
              <Card>
                <p className="text-body-sm text-steel">
                  {r.message.conversation.company.name} ↔ {r.message.conversation.alumni.name} · dilaporkan {r.reportedBy.name} · {formatDateTime(r.createdAt)}
                </p>
                <blockquote className="mt-3 border-l-2 border-control pl-4 text-body-md text-ink">
                  {r.message.body ?? '(lampiran)'}
                  <footer className="mt-1 text-caption text-steel">{r.message.sender.name} · {formatDateTime(r.message.createdAt)}</footer>
                </blockquote>
                <p className="mt-3 text-body-sm text-charcoal">Alasan: {r.reason}</p>
                {r.status === 'open' ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="secondary" busy={resolve.isPending && resolve.variables?.id === r.id && resolve.variables.action === 'reviewed'} onClick={() => resolve.mutate({ id: r.id, action: 'reviewed' })}>Tidak melanggar</Button>
                    <Button variant="danger" busy={resolve.isPending && resolve.variables?.id === r.id && resolve.variables.action === 'actioned'} onClick={() => resolve.mutate({ id: r.id, action: 'actioned' })}>Bekukan percakapan</Button>
                  </div>
                ) : (
                  <p className="mt-3 text-caption text-steel">{reportStatus[r.status]} oleh {r.reviewedBy?.name}</p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ---------------------------------------------------------------- ekspor (G2)

interface ExportJob {
  id: string;
  type: 'kemdikti' | 'statistik' | 'alumni' | 'pelamar';
  format: 'xlsx' | 'csv';
  templateVersion: string | null;
  filters: { labelMode?: LabelMode } | null;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  rowCount: number | null;
  warningCount: number | null;
  expiresAt: string | null;
  errorMessage: string | null;
  createdAt: string;
}

const exportLabel = { kemdikti: 'Data tracer study', statistik: 'Statistik per prodi', alumni: 'Daftar alumni', pelamar: 'Pelamar' } as const;

type LabelMode = 'kode' | 'pertanyaan';
const labelModes: { value: LabelMode; title: string; hint: string }[] = [
  {
    value: 'kode',
    title: 'Kode Kemdiktisaintek',
    hint: 'Kolom F8, F502, F505, dst. dan nilai berupa kode, mengikuti template unggah tracerstudy.kemdiktisaintek.go.id.',
  },
  {
    value: 'pertanyaan',
    title: 'Teks pertanyaan',
    hint: 'Judul kolom = kalimat pertanyaan dan nilai = jawaban yang dipilih alumni. Termasuk pertanyaan tambahan kampus.',
  },
];
const labelModeText = (j: ExportJob) => (j.type !== 'kemdikti' ? '' : j.filters?.labelMode === 'pertanyaan' ? ' · teks pertanyaan' : ' · kode Kemdiktisaintek');

export function ExportsPage() {
  const queryClient = useQueryClient();
  const periods = useQuery({ queryKey: ['periods'], queryFn: () => get<TracerPeriod[]>('/admin/tracer-periods') });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const jobs = useQuery({
    queryKey: ['exports'],
    queryFn: () => get<ExportJob[]>('/admin/exports'),
    refetchInterval: (q) => (q.state.data?.some((j) => j.status === 'queued' || j.status === 'processing') ? 2000 : false),
  });
  const [form, setForm] = useState({ type: 'kemdikti', format: 'xlsx', periodId: '', studyProgramId: '', labelMode: 'kode' as LabelMode });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const request = useMutation({
    mutationFn: () =>
      post('/admin/exports', {
        type: form.type,
        format: form.format,
        periodId: form.type === 'alumni' ? undefined : form.periodId,
        studyProgramId: form.studyProgramId || undefined,
        labelMode: form.type === 'kemdikti' ? form.labelMode : undefined,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['exports'] }),
  });
  const dl = useMutation({ mutationFn: (id: string) => openSigned(`/admin/exports/${id}/download`) });
  const needsPeriod = form.type !== 'alumni';

  return (
    <>
      <PageHeader eyebrow="Tracer study" title="Ekspor data">
        Data tracer study bisa diekspor dengan kode Kemdiktisaintek (untuk diunggah) atau dengan teks pertanyaan (untuk dibaca kampus). Pada format kode, baris dengan kolom wajib kosong tetap diekspor dan dicantumkan di sheet "peringatan". Berkas tersedia 7 hari.
      </PageHeader>
      <Card>
        <form
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            request.mutate();
          }}
        >
          <Field label="Jenis ekspor">
            {(p) => (
              <Select {...p} value={form.type} onChange={set('type')}>
                {(['kemdikti', 'statistik', 'alumni'] as const).map((t) => <option key={t} value={t}>{exportLabel[t]}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Format">
            {(p) => (
              <Select {...p} value={form.format} onChange={set('format')}>
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV</option>
              </Select>
            )}
          </Field>
          {needsPeriod && (
            <Field label="Periode tracer" required>
              {(p) => (
                <Select {...p} value={form.periodId} onChange={set('periodId')}>
                  <option value="">Pilih periode</option>
                  {periods.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
              )}
            </Field>
          )}
          <Field label="Program studi">
            {(p) => (
              <Select {...p} value={form.studyProgramId} onChange={set('studyProgramId')}>
                <option value="">Semua dalam cakupan saya</option>
                {programs.data?.map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}</option>)}
              </Select>
            )}
          </Field>
          {form.type === 'kemdikti' && (
            <fieldset className="sm:col-span-2 xl:col-span-4">
              <legend className="mb-2 text-body-sm font-medium text-ink">Format kolom</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {labelModes.map((m) => (
                  <label
                    key={m.value}
                    className={`flex min-h-11 cursor-pointer gap-3 rounded-lg border p-4 ${form.labelMode === m.value ? 'border-brand-strong bg-brand-soft' : 'border-hairline hover:bg-surface'}`}
                  >
                    <input
                      type="radio"
                      name="labelMode"
                      value={m.value}
                      checked={form.labelMode === m.value}
                      onChange={() => setForm((f) => ({ ...f, labelMode: m.value }))}
                      className="mt-1 h-4 w-4 accent-[rgb(var(--brand-strong))]"
                    />
                    <span>
                      <span className="block text-body-sm font-medium text-ink">{m.title}</span>
                      <span className="mt-1 block text-caption text-charcoal">{m.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {request.error && <div className="sm:col-span-2 xl:col-span-4"><Notice tone="error">{(request.error as Error).message}</Notice></div>}
          <div className="flex justify-end sm:col-span-2 xl:col-span-4"><Button type="submit" busy={request.isPending} disabled={needsPeriod && !form.periodId}>Buat berkas ekspor</Button></div>
        </form>
      </Card>

      <section className="mt-10" aria-labelledby="exports-title">
        <h2 id="exports-title" className="text-h5">Berkas ekspor</h2>
        {dl.error && <div className="mt-3"><Notice tone="error">{(dl.error as Error).message}</Notice></div>}
        {jobs.isPending ? (
          <Loading what="berkas" />
        ) : jobs.isError ? (
          <ErrorState error={jobs.error} retry={() => jobs.refetch()} />
        ) : !jobs.data.length ? (
          <div className="mt-4"><EmptyState title="Belum ada ekspor">Berkas yang Anda buat muncul di sini dan tersedia 7 hari.</EmptyState></div>
        ) : (
          <TableWrap className="mt-4">
            <table className="data-table min-w-[860px]">
              <thead>
                <tr>
                  <th>Berkas</th>
                  <th>Dibuat</th>
                  <th className="text-right">Baris</th>
                  <th className="text-right">Perlu dilengkapi</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {jobs.data.map((j) => {
                  const expired = j.expiresAt && new Date(j.expiresAt) < new Date();
                  return (
                    <tr key={j.id}>
                      <th scope="row" className="font-normal">
                        <span className="block font-medium text-ink">{exportLabel[j.type]}{labelModeText(j)}</span>
                        <span className="block text-caption text-steel">{j.format.toUpperCase()}{j.templateVersion && ` · template ${j.templateVersion}`}</span>
                        {j.errorMessage && <span className="mt-1 block text-caption text-error">{j.errorMessage}</span>}
                      </th>
                      <td className="whitespace-nowrap text-steel">{formatDateTime(j.createdAt)}</td>
                      <td className="text-right tabular-nums">{j.rowCount ?? '—'}</td>
                      <td className="text-right tabular-nums">{j.warningCount ? <span className="font-medium text-warn">{j.warningCount}</span> : '—'}</td>
                      <td>
                        {j.status === 'completed' && !expired ? (
                          <Badge tone="success">Siap</Badge>
                        ) : (
                          <Badge tone={j.status === 'failed' ? 'error' : expired ? 'neutral' : 'info'}>{j.status === 'failed' ? 'Gagal' : expired ? 'Kedaluwarsa' : 'Diproses'}</Badge>
                        )}
                      </td>
                      <td className="text-right">
                        {j.status === 'completed' && !expired ? (
                          <RowActions><IconButton icon="download" label="Unduh berkas ekspor" busy={dl.isPending && dl.variables === j.id} onClick={() => dl.mutate(j.id)} /></RowActions>
                        ) : (
                          <span className="text-caption text-steel">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </>
  );
}
