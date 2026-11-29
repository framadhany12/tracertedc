import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { ConfirmButton, exportRegistrations, FlyerThumb, RegistrantsModal, SeminarForm, SeminarPhaseBadge } from '../../components/seminar/SeminarManage';
import { Button, cx, EmptyState, ErrorState, Field, Loading, Meta, Modal, Notice, PageHeader, pillClass, pillCountClass, TableWrap, Textarea } from '../../components/ui';
import { del, get, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { seminarModeLabel } from '../../lib/labels';
import type { AdminSeminar } from '../../lib/types';

const BASE = '/admin/seminars' as const;
type Filter = 'semua' | 'pending' | 'kampus' | 'perusahaan' | 'dibatalkan';
const FILTER_LABEL: Record<Filter, string> = { semua: 'Semua', pending: 'Usulan menunggu', kampus: 'Seminar kampus', perusahaan: 'Usulan perusahaan', dibatalkan: 'Dibatalkan' };

export function SeminarsAdminPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin-seminars'], queryFn: () => get<AdminSeminar[]>(BASE) });
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [viewing, setViewing] = useState<AdminSeminar | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const all = useMemo(() => query.data ?? [], [query.data]);
  const pendingCount = all.filter((s) => s.status === 'pending').length;
  const [filter, setFilter] = useState<Filter>('semua');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-seminars'] });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'publish' | 'cancel' | 'delete' | 'restore' }) =>
      action === 'delete' ? del(`${BASE}/${id}`) : post<{ status?: string }>(`${BASE}/${id}/${action}`),
    onSuccess: refresh,
  });
  // Server memilih tujuan pemulihan; tampilkan hasilnya supaya admin tahu langkah berikutnya.
  const restoredTo = act.isSuccess && act.variables?.action === 'restore' ? (act.data as { status?: string } | undefined)?.status : undefined;
  const restoredTitle = restoredTo ? all.find((s) => s.id === act.variables?.id)?.title : undefined;
  const exporting = useMutation({ mutationFn: (s: AdminSeminar) => exportRegistrations(BASE, s) });
  // Ambil dari data terbaru supaya pratinjau flyer di form ikut berubah setelah unggah/hapus.
  const editing = editingId === 'new' ? 'new' : (all.find((s) => s.id === editingId) ?? null);
  const reviewing = all.find((s) => s.id === reviewingId) ?? null;

  const match = (s: AdminSeminar, f: Filter) =>
    f === 'semua' ||
    (f === 'pending' ? s.status === 'pending' : f === 'dibatalkan' ? s.status === 'cancelled' : f === 'kampus' ? !s.companyId : !!s.companyId);
  // Usulan menunggu selalu di atas agar tidak terlewat.
  const rows = all.filter((s) => match(s, filter)).sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Seminar" actions={<Button onClick={() => setEditingId('new')}>Buat seminar</Button>}>
        Seminar yang tayang muncul di halaman publik beserta flyernya. Usulan dari perusahaan mitra baru tayang setelah Anda setujui.
      </PageHeader>

      {pendingCount > 0 && filter !== 'pending' && (
        <div className="mb-4">
          <Notice tone="warn" title={`${pendingCount} usulan seminar dari perusahaan menunggu verifikasi`} action={<Button variant="secondary" onClick={() => setFilter('pending')}>Tinjau</Button>}>
            Usulan belum tampil di halaman publik sampai Anda menyetujuinya.
          </Notice>
        </div>
      )}

      <div role="group" aria-label="Filter seminar" className="mb-3 flex gap-1 overflow-x-auto rounded-xl border border-hairline bg-panel p-3">
        {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(filter === f))}
          >
            {FILTER_LABEL[f]}
            <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(filter === f))}>{all.filter((s) => match(s, f)).length}</span>
          </button>
        ))}
      </div>

      {(act.error ?? exporting.error) && <div className="mb-3"><Notice tone="error">{((act.error ?? exporting.error) as Error).message}</Notice></div>}
      {restoredTo && (
        <div className="mb-3">
          <Notice tone="success" title={`"${restoredTitle ?? 'Seminar'}" dipulihkan`}>
            {restoredTo === 'published'
              ? 'Seminar tayang kembali di halaman publik. Pendaftar lama tetap tercatat dan diberi tahu.'
              : restoredTo === 'pending'
                ? 'Jadwal sudah lewat atau data belum lengkap, jadi usulan kembali ke "Menunggu verifikasi". Perbarui jadwalnya lewat Ubah, lalu setujui.'
                : 'Jadwal sudah lewat atau data belum lengkap, jadi seminar kembali menjadi draf. Perbarui jadwalnya lewat Ubah, lalu tayangkan.'}
          </Notice>
        </div>
      )}

      {query.isPending ? (
        <Loading what="seminar" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState
          title={filter === 'pending' ? 'Tidak ada usulan yang menunggu' : 'Belum ada seminar'}
          action={filter === 'semua' ? <Button onClick={() => setEditingId('new')}>Buat seminar</Button> : undefined}
        />
      ) : (
        <TableWrap>
          <table className="data-table min-w-[1080px]">
            <thead>
              <tr>
                <th className="w-16"><span className="sr-only">Flyer</span></th>
                <th>Seminar</th>
                <th>Penyelenggara</th>
                <th>Waktu</th>
                <th className="text-right">Pendaftar</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const busy = act.isPending && act.variables?.id === s.id;
                return (
                  <tr key={s.id}>
                    <td><FlyerThumb url={s.flyerUrl} /></td>
                    <th scope="row" className="font-normal">
                      <span className="block font-medium text-ink">{s.title}</span>
                      <span className="block text-caption text-steel">{seminarModeLabel[s.mode]}{s.location ? ` · ${s.location}` : ''}</span>
                    </th>
                    <td>
                      {s.company ? (
                        <>
                          <span className="block text-ink">{s.company.name}</span>
                          {s.submittedAt && <span className="block text-caption text-steel">Diajukan {formatDateTime(s.submittedAt)}</span>}
                        </>
                      ) : (
                        <span className="text-steel">Kampus</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">{formatDateTime(s.startsAt)}</td>
                    <td className="text-right tabular-nums">{s.registered}{s.quota ? ` / ${s.quota}` : ''}</td>
                    <td><SeminarPhaseBadge phase={s.phase} /></td>
                    <td className="text-right">
                      <RowActions>
                        {s.status === 'pending' ? (
                          <IconButton icon="eye" label="Tinjau usulan" tone="primary" onClick={() => setReviewingId(s.id)} />
                        ) : (
                          <>
                            {s.registered > 0 && <IconButton icon="users" label="Lihat pendaftar" onClick={() => setViewing(s)} />}
                            {s.registered > 0 && (
                              <IconButton icon="download" label="Ekspor peserta ke Excel" busy={exporting.isPending && exporting.variables?.id === s.id} onClick={() => exporting.mutate(s)} />
                            )}
                            {s.status !== 'cancelled' && s.status !== 'rejected' && <IconButton icon="pencil" label="Ubah seminar" onClick={() => setEditingId(s.id)} />}
                            {s.status === 'draft' && <IconButton icon="send" label="Tayangkan" tone="primary" busy={busy} onClick={() => act.mutate({ id: s.id, action: 'publish' })} />}
                            {s.status === 'draft' && s.registered === 0 && <IconButton icon="trash" label="Hapus draf" tone="danger" busy={busy} onClick={() => act.mutate({ id: s.id, action: 'delete' })} />}
                            {s.phase === 'upcoming' && <ConfirmButton icon="xCircle" label="Batalkan seminar" confirmLabel="Ya, batalkan" busy={busy} onConfirm={() => act.mutate({ id: s.id, action: 'cancel' })} />}
                            {s.status === 'cancelled' && (
                              <ConfirmButton icon="rotate" label="Pulihkan seminar" confirmLabel="Ya, pulihkan" tone="primary" busy={busy} onConfirm={() => act.mutate({ id: s.id, action: 'restore' })} />
                            )}
                          </>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrap>
      )}

      <SeminarForm base={BASE} seminar={editingId ? editing : null} onClose={() => setEditingId(null)} onSaved={refresh} note="Disimpan sebagai draf. Tayangkan dari daftar seminar setelah siap." />
      <RegistrantsModal base={BASE} seminar={viewing} onClose={() => setViewing(null)} />
      <ReviewModal seminar={reviewing} onClose={() => setReviewingId(null)} onDone={refresh} />
    </>
  );
}

/** Tinjau usulan seminar perusahaan: lihat isi lengkap + flyer, lalu setujui (langsung tayang) atau tolak dengan alasan. */
function ReviewModal({ seminar: s, onClose, onDone }: { seminar: AdminSeminar | null; onClose: () => void; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: (action: 'publish' | 'reject') => post(`${BASE}/${s!.id}/${action}`, { note: note.trim() || undefined }),
    onSuccess: () => {
      onDone();
      close();
    },
  });
  const close = () => {
    setRejecting(false);
    setNote('');
    decide.reset();
    onClose();
  };

  return (
    <Modal
      open={!!s}
      onClose={close}
      size="lg"
      title={s?.title ?? 'Usulan seminar'}
      description={s?.company ? `Usulan dari ${s.company.name}` : undefined}
      footer={
        rejecting ? (
          <>
            <Button variant="ghost" onClick={() => setRejecting(false)}>Kembali</Button>
            <Button variant="danger" busy={decide.isPending} disabled={!note.trim()} onClick={() => decide.mutate('reject')}>Tolak usulan</Button>
          </>
        ) : (
          <>
            <Button variant="danger" onClick={() => setRejecting(true)}>Tolak</Button>
            <Button busy={decide.isPending} onClick={() => decide.mutate('publish')}>Setujui & tayangkan</Button>
          </>
        )
      }
    >
      {s && (
        <div className="flex flex-col gap-5">
          {rejecting && (
            <Field label="Alasan penolakan" hint="Dikirim ke perusahaan. Mereka bisa memperbaiki lalu mengajukan ulang." required>
              {(p) => <Textarea {...p} autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />}
            </Field>
          )}
          {!rejecting && (
            <p className="text-body-sm text-charcoal">
              Bila disetujui, seminar langsung tampil di halaman publik dan semua alumni mendapat notifikasi.
            </p>
          )}
          {decide.error && <Notice tone="error">{(decide.error as Error).message}</Notice>}

          <div className="flex flex-col gap-5 sm:flex-row">
            {s.flyerUrl && <img src={s.flyerUrl} alt={`Flyer ${s.title}`} className="w-full max-w-[220px] self-start rounded-lg border border-hairline object-contain" />}
            <div className="min-w-0 flex-1">
              <Meta
                items={[
                  ['Waktu', `${formatDateTime(s.startsAt)}${s.endsAt ? ` – ${formatDateTime(s.endsAt)}` : ''}`],
                  ['Mode', seminarModeLabel[s.mode]],
                  ['Lokasi', s.location],
                  ['Tautan daring', s.meetingUrl],
                  ['Pembicara', s.speaker],
                  ['Kuota', s.quota ? String(s.quota) : 'Tidak dibatasi'],
                  ['Batas pendaftaran', s.registrationDeadline ? formatDateTime(s.registrationDeadline) : 'Saat seminar dimulai'],
                  ['Kontak perusahaan', [s.company?.contactName, s.company?.contactPhone, s.company?.contactEmail].filter(Boolean).join(' · ')],
                ]}
              />
            </div>
          </div>
          <p className="whitespace-pre-line text-body-sm text-charcoal">{s.description}</p>
        </div>
      )}
    </Modal>
  );
}
