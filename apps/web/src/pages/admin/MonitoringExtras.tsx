import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Card, Checkbox, Notice } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDateTime, percent } from '../../lib/format';
import { activityLabel, relevanceLabel } from '../../lib/labels';

interface Campaign {
  id: string;
  createdAt: string;
  channels: string[];
  targetStatuses: string[];
  targetCount: number;
  queuedCount: number;
  skippedCount: number;
  failedCount: number;
  sentBy: { name: string } | null;
  delivery: Record<string, number>;
}

interface Summary {
  respondents: number;
  activity: { key: string; count: number }[];
  relevance: { key: string; count: number }[];
  salary: { key: string; count: number }[];
  waiting: { avgMonths: number | null; withinLimit: number; limitMonths: number; known: number };
  topEmployers: { name: string; count: number; viaPortal: number }[];
}

export function ReminderPanel({ periodId, active }: { periodId: string; active: boolean }) {
  const queryClient = useQueryClient();
  const [statuses, setStatuses] = useState(['belum_mengisi']);
  const [channels, setChannels] = useState(['email', 'whatsapp']);
  const history = useQuery({ queryKey: ['campaigns', periodId], queryFn: () => get<Campaign[]>(`/admin/tracer-periods/${periodId}/reminder-campaigns`) });
  const send = useMutation({
    mutationFn: () => post<{ targetCount: number; queuedCount: number; skippedCount: number }>(`/admin/tracer-periods/${periodId}/reminders`, { targetStatuses: statuses, channels }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['campaigns', periodId] }),
  });
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <section className="mt-10" aria-labelledby="reminder-title">
      <h2 id="reminder-title" className="text-h5">Kirim pengingat</h2>
      <p className="mt-1 text-body-sm text-steel">Alumni yang sudah diingatkan lewat channel yang sama dalam 24 jam terakhir otomatis dilewati.</p>
      {active ? (
        <Card className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset>
              <legend className="text-body-sm font-medium text-ink">Target</legend>
              <div className="mt-2 flex flex-col gap-2">
                <Checkbox label="Belum mengisi" checked={statuses.includes('belum_mengisi')} onChange={() => toggle(statuses, setStatuses, 'belum_mengisi')} />
                <Checkbox label="Sedang mengisi" checked={statuses.includes('sedang_mengisi')} onChange={() => toggle(statuses, setStatuses, 'sedang_mengisi')} />
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-body-sm font-medium text-ink">Channel</legend>
              <div className="mt-2 flex flex-col gap-2">
                <Checkbox label="Email" checked={channels.includes('email')} onChange={() => toggle(channels, setChannels, 'email')} />
                <Checkbox label="WhatsApp" checked={channels.includes('whatsapp')} onChange={() => toggle(channels, setChannels, 'whatsapp')} />
              </div>
            </fieldset>
          </div>
          {send.error && <div className="mt-3"><Notice tone="error">{(send.error as Error).message}</Notice></div>}
          {send.data && <div className="mt-3"><Notice tone="success">{send.data.queuedCount} pesan diantrekan untuk {send.data.targetCount} alumni; {send.data.skippedCount} dilewati (tanpa kontak atau sudah diingatkan 24 jam terakhir).</Notice></div>}
          <Button className="mt-4" busy={send.isPending} disabled={!statuses.length || !channels.length} onClick={() => send.mutate()}>Kirim pengingat</Button>
        </Card>
      ) : (
        <p className="mt-3 text-body-sm text-steel">Pengingat hanya bisa dikirim saat periode aktif.</p>
      )}
      {history.data && history.data.length > 0 && (
        <div className="mt-4 relative overflow-x-auto rounded-xl border border-hairline bg-panel">
          <table className="data-table min-w-[640px]">
            <caption className="sr-only">Riwayat kampanye pengingat</caption>
            <thead>
              <tr>
                <th scope="col" className="font-medium">Waktu</th>
                <th scope="col" className="font-medium">Oleh</th>
                <th scope="col" className="text-right font-medium">Target</th>
                <th scope="col" className="text-right font-medium">Terkirim</th>
                <th scope="col" className="text-right font-medium">Gagal</th>
                <th scope="col" className="text-right font-medium">Dilewati</th>
              </tr>
            </thead>
            <tbody>
              {history.data.map((c) => (
                <tr key={c.id}>
                  <td>{formatDateTime(c.createdAt)}<span className="block text-caption text-steel">{c.channels.join(' + ')}</span></td>
                  <td>{c.sentBy?.name ?? 'Otomatis'}</td>
                  <td className="text-right tabular-nums">{c.targetCount}</td>
                  <td className="text-right tabular-nums">{(c.delivery.sent ?? 0) + (c.delivery.delivered ?? 0)}{c.delivery.queued ? ` (+${c.delivery.queued} antre)` : ''}</td>
                  <td className="text-right tabular-nums">{c.delivery.failed ?? 0}</td>
                  <td className="text-right tabular-nums">{c.skippedCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Distribution({ title, rows, labels }: { title: string; rows: { key: string; count: number }[]; labels?: Record<string, string> }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <div>
      <h3 className="text-body-md font-semibold text-ink">{title}</h3>
      {!total ? (
        <p className="mt-2 text-body-sm text-steel">Belum ada data.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.key} className="text-body-sm">
              <div className="flex justify-between gap-2">
                <span className="text-charcoal">{labels?.[r.key] ?? r.key}</span>
                <span className="tabular-nums text-ink">{r.count} · {percent(r.count, total)}%</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface" aria-hidden>
                <div className="h-2 rounded-full bg-primary" style={{ width: `${percent(r.count, total)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SummaryPanel({ periodId }: { periodId: string }) {
  const summary = useQuery({ queryKey: ['summary', periodId], queryFn: () => get<Summary>(`/admin/reports/summary?periodId=${periodId}`) });
  if (!summary.data) return null;
  const s = summary.data;
  return (
    <section className="mt-10" aria-labelledby="summary-title">
      <h2 id="summary-title" className="text-h5">Hasil dari {s.respondents} responden</h2>
      <p className="mt-1 text-body-sm text-steel">
        {s.waiting.known
          ? `Rata-rata masa tunggu kerja pertama ${s.waiting.avgMonths} bulan; ${s.waiting.withinLimit} dari ${s.waiting.known} mendapat kerja dalam ${s.waiting.limitMonths} bulan setelah lulus.`
          : 'Belum ada responden yang bekerja atau berwiraswasta.'}
      </p>
      <div className="mt-6 grid gap-8 md:grid-cols-2 xl:grid-cols-3">
        <Distribution title="Kegiatan saat ini" rows={s.activity} labels={activityLabel} />
        <Distribution title="Kesesuaian dengan bidang studi" rows={s.relevance} labels={{ ...relevanceLabel, tidak_diisi: 'Tidak diisi' }} />
        <Distribution title="Pendapatan per bulan" rows={s.salary} />
      </div>
      {s.topEmployers.length > 0 && (
        <div className="mt-8">
          <h3 className="text-body-md font-semibold text-ink">Tempat kerja terbanyak</h3>
          <ol className="mt-3 flex flex-col gap-1 text-body-sm">
            {s.topEmployers.map((e) => (
              <li key={e.name} className="flex justify-between gap-2 border-b border-hairline-soft py-1">
                <span className="text-charcoal">{e.name}{e.viaPortal > 0 && <span className="text-steel"> · {e.viaPortal} lewat portal</span>}</span>
                <span className="tabular-nums text-ink">{e.count}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
