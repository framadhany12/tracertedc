import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TracerStatus } from '@tracer/shared';
import { useEffect, useState } from 'react';
import { IconButton } from '../../components/IconButton';
import { TracerBadge } from '../../components/status';
import { RevisionHistory } from '../../components/tracer/RevisionHistory';
import { Button, EmptyState, ErrorState, Field, Loading, Mono, Notice, PageHeader, Select, Textarea } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate, formatDateTime, percent } from '../../lib/format';
import { tracerStatusLabel } from '../../lib/labels';
import { useWatchPeriod } from '../../lib/realtime';
import type { MonitoringRow, ResponseRow, TracerPeriod, TracerRevision } from '../../lib/types';
import { ReminderPanel, SummaryPanel } from './MonitoringExtras';

// Di bawah ambang ini capaian IKU per prodi ditandai belum representatif (keputusan tampilan, bukan regulasi).
const LOW_RESPONSE_RATE = 50;

export function MonitoringPage() {
  const periods = useQuery({ queryKey: ['periods'], queryFn: () => get<TracerPeriod[]>('/admin/tracer-periods') });
  const [periodId, setPeriodId] = useState<string>('');

  useEffect(() => {
    if (!periodId && periods.data?.length) setPeriodId((periods.data.find((p) => p.status === 'active') ?? periods.data[0]).id);
  }, [periods.data, periodId]);

  if (periods.isPending) return <Loading what="periode tracer" />;
  if (periods.isError) return <ErrorState error={periods.error} retry={() => periods.refetch()} />;
  if (!periods.data.length) {
    return (
      <>
        <PageHeader eyebrow="Tracer study" title="Monitoring pengisian" />
        <EmptyState title="Belum ada periode tracer">Buat periode tracer dan aktifkan untuk mulai memantau pengisian.</EmptyState>
      </>
    );
  }

  const period = periods.data.find((p) => p.id === periodId);
  return (
    <>
      <PageHeader
        eyebrow="Tracer study"
        title="Monitoring pengisian"
        actions={
          <div className="w-full sm:w-72">
            <label htmlFor="period" className="sr-only">
              Periode
            </label>
            <Select id="period" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              {periods.data.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        }
      >
        {period &&
          `Lulusan ${period.graduationYearFrom}${period.graduationYearTo !== period.graduationYearFrom ? `–${period.graduationYearTo}` : ''} · ${formatDate(period.startsAt)} sampai ${formatDate(period.endsAt)} · ${period.status === 'active' ? 'sedang berjalan' : period.status === 'closed' ? 'sudah ditutup' : 'draf'}`}
      </PageHeader>
      {periodId && <PeriodMonitoring periodId={periodId} />}
      {periodId && <ReminderPanel periodId={periodId} active={period?.status === 'active'} />}
      {periodId && <SummaryPanel periodId={periodId} />}
    </>
  );
}

function PeriodMonitoring({ periodId }: { periodId: string }) {
  useWatchPeriod(periodId);
  const monitoring = useQuery({
    queryKey: ['monitoring', periodId],
    queryFn: () => get<{ rows: MonitoringRow[] }>(`/admin/tracer-periods/${periodId}/monitoring`),
    refetchInterval: 30_000,
  });
  const [programId, setProgramId] = useState<string | null>(null);

  if (monitoring.isPending) return <Loading what="angka pengisian" />;
  if (monitoring.isError) return <ErrorState error={monitoring.error} retry={() => monitoring.refetch()} />;
  const rows = monitoring.data.rows;
  if (!rows.length) return <EmptyState title="Belum ada alumni target di cakupan Anda">Periksa rentang tahun lulus periode atau cakupan prodi akun Anda.</EmptyState>;

  const total = rows.reduce(
    (t, r) => ({ total: t.total + r.total, selesai: t.selesai + r.selesai, iku: t.iku + r.iku1Count, kontak: t.kontak + r.contactMissing }),
    { total: 0, selesai: 0, iku: 0, kontak: 0 },
  );

  return (
    <>
      <p className="mb-4 text-body-md text-charcoal">
        <span className="font-semibold text-ink">{percent(total.selesai, total.total)}%</span> alumni target sudah mengisi ({total.selesai} dari {total.total}).
        {total.kontak > 0 && ` ${total.kontak} alumni tidak punya email maupun nomor HP, jadi tidak bisa diingatkan.`} Prodi dengan pengisian terendah di atas.
      </p>

      <div className="relative overflow-x-auto rounded-xl border border-hairline bg-panel">
        <table className="data-table min-w-[820px]">
          <caption className="sr-only">Pengisian dan capaian IKU 1 per program studi</caption>
          <thead>
            <tr>
              <th scope="col" className="font-medium">Program studi</th>
              <th scope="col" className="text-right font-medium">Response rate</th>
              <th scope="col" className="text-right font-medium">Selesai</th>
              <th scope="col" className="text-right font-medium">Sedang</th>
              <th scope="col" className="text-right font-medium">Belum</th>
              <th scope="col" className="text-right font-medium">Tanpa kontak</th>
              <th scope="col" className="text-right font-medium">Capaian IKU 1</th>
              <th scope="col" className="text-right font-medium">Masa tunggu</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const rate = percent(r.selesai, r.total);
              const low = rate < LOW_RESPONSE_RATE;
              return (
                <tr key={r.studyProgram.id} className={programId === r.studyProgram.id ? 'bg-surface' : undefined}>
                  <th scope="row" className="font-normal">
                    <button
                      type="button"
                      className="-my-3 inline-flex min-h-11 items-center text-left font-medium text-ink underline-offset-4 hover:underline"
                      aria-expanded={programId === r.studyProgram.id}
                      onClick={() => setProgramId(programId === r.studyProgram.id ? null : r.studyProgram.id)}
                    >
                      {r.studyProgram.level} {r.studyProgram.name}
                    </button>
                    <span className="ml-2">
                      <Mono>{r.studyProgram.pddiktiCode}</Mono>
                    </span>
                  </th>
                  <td className={`px-3 py-3 text-right tabular-nums ${low ? 'font-semibold text-error' : 'text-ink'}`}>{rate}%</td>
                  <td className="text-right tabular-nums">{r.selesai}</td>
                  <td className="text-right tabular-nums">{r.sedangMengisi}</td>
                  <td className="text-right tabular-nums">{r.belumMengisi}</td>
                  <td className="text-right tabular-nums">{r.contactMissing}</td>
                  <td className="text-right tabular-nums">
                    {r.selesai ? `${percent(r.iku1Count, r.selesai)}%` : '—'}
                    {low && r.selesai > 0 && <span className="block text-caption text-steel">belum representatif</span>}
                  </td>
                  <td className="text-right tabular-nums">{r.avgWaitingMonths === null ? '—' : `${r.avgWaitingMonths} bln`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-caption text-steel">
        Capaian IKU 1 = responden yang bekerja layak, berwiraswasta, atau studi lanjut dibagi jumlah responden selesai. Ambang dibaca dari pengaturan sistem. Angka diperbarui otomatis saat alumni mengisi.
      </p>

      {programId && <ResponsesList periodId={periodId} programId={programId} name={rows.find((r) => r.studyProgram.id === programId)!.studyProgram.name} />}
    </>
  );
}

function ResponsesList({ periodId, programId, name }: { periodId: string; programId: string; name: string }) {
  const [status, setStatus] = useState<TracerStatus | ''>('belum_mengisi');
  const params = new URLSearchParams({ studyProgramId: programId, ...(status ? { status } : {}) });
  const query = useQuery({
    queryKey: ['responses', periodId, programId, status],
    queryFn: () => get<ResponseRow[]>(`/admin/tracer-periods/${periodId}/responses?${params}`),
  });

  return (
    <section className="mt-10" aria-labelledby="responses-title">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 id="responses-title" className="text-h5">
          Alumni {name}
        </h2>
        <div className="w-full sm:w-56">
          <label htmlFor="status-filter" className="sr-only">
            Status pengisian
          </label>
          <Select id="status-filter" value={status} onChange={(e) => setStatus(e.target.value as TracerStatus | '')}>
            <option value="">Semua status</option>
            {(Object.keys(tracerStatusLabel) as TracerStatus[]).map((s) => (
              <option key={s} value={s}>
                {tracerStatusLabel[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {query.isPending ? (
        <Loading what="daftar alumni" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title="Tidak ada alumni dengan status ini" />
      ) : (
        <ul className="divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
          {query.data.map((r) => (
            <ResponseItem key={r.id} row={r} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ResponseItem({ row }: { row: ResponseRow }) {
  const queryClient = useQueryClient();
  const [reopening, setReopening] = useState(false);
  const [reason, setReason] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const history = useQuery({
    queryKey: ['admin-tracer-revisions', row.id],
    queryFn: () => get<{ revisions: TracerRevision[] }>(`/admin/tracer-responses/${row.id}/revisions`),
    enabled: showHistory,
  });
  const reopen = useMutation({
    mutationFn: () => post(`/admin/tracer-responses/${row.id}/reopen`, { reason }),
    onSuccess: () => {
      setReopening(false);
      queryClient.invalidateQueries({ queryKey: ['responses'] });
      queryClient.invalidateQueries({ queryKey: ['monitoring'] });
    },
  });

  return (
    <li className="p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-body-md font-medium text-ink">
            {row.alumni.name} <Mono>{row.alumni.nim}</Mono>
          </p>
          <p className="text-body-sm text-steel">
            {row.alumni.contactMissing
              ? 'Tidak ada email maupun nomor HP. Lengkapi lewat impor data alumni.'
              : [row.alumni.email, row.alumni.phone].filter(Boolean).join(' · ')}
          </p>
          {row.submittedAt && <p className="text-caption text-steel">Dikirim {formatDateTime(row.submittedAt)}</p>}
        </div>
        <div className="flex items-center gap-2">
          <TracerBadge status={row.status} />
          {row.submittedAt && (
            <IconButton icon="timeline" label={showHistory ? 'Tutup riwayat pengisian' : 'Lihat riwayat pengisian'} tone={showHistory ? 'primary' : 'neutral'} onClick={() => setShowHistory((v) => !v)} />
          )}
          {row.status === 'selesai' && !reopening && (
            <IconButton icon="rotate" label="Buka ulang kuesioner" onClick={() => setReopening(true)} />
          )}
        </div>
      </div>
      {showHistory && (
        <div className="mt-4">
          {history.isPending ? <Loading what="riwayat pengisian" /> : history.isError ? <ErrorState error={history.error} retry={() => history.refetch()} /> : <RevisionHistory revisions={history.data.revisions} defaultOpen />}
        </div>
      )}
      {reopening && (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            reopen.mutate();
          }}
        >
          <Field label="Alasan membuka ulang" hint="Terlihat oleh alumni dan tercatat di log audit." required>
            {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} minLength={5} maxLength={255} />}
          </Field>
          {reopen.error && <Notice tone="error">{(reopen.error as Error).message}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" busy={reopen.isPending} disabled={reason.trim().length < 5}>
              Buka ulang kuesioner
            </Button>
            <Button type="button" variant="ghost" onClick={() => setReopening(false)}>
              Batal
            </Button>
          </div>
        </form>
      )}
    </li>
  );
}
