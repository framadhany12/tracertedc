import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { ConfirmButton, exportRegistrations, FlyerThumb, RegistrantsModal, SeminarForm, SeminarPhaseBadge } from '../../components/seminar/SeminarManage';
import { Button, EmptyState, ErrorState, Loading, Notice, PageHeader, TableWrap } from '../../components/ui';
import { del, get, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { seminarModeLabel } from '../../lib/labels';
import type { AdminSeminar } from '../../lib/types';

const BASE = '/employer/seminars' as const;

/** Perusahaan mengusulkan seminar; tayang di halaman publik setelah disetujui admin kampus. */
export function EmployerSeminarsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['employer-seminars'], queryFn: () => get<AdminSeminar[]>(BASE) });
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [viewing, setViewing] = useState<AdminSeminar | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['employer-seminars'] });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'submit' | 'withdraw' | 'delete' }) =>
      action === 'delete' ? del(`${BASE}/${id}`) : post(`${BASE}/${id}/${action}`),
    onSuccess: refresh,
  });
  const exporting = useMutation({ mutationFn: (s: AdminSeminar) => exportRegistrations(BASE, s) });
  const all = query.data ?? [];
  const editing = editingId === 'new' ? 'new' : (all.find((s) => s.id === editingId) ?? null);

  return (
    <>
      <PageHeader eyebrow="Perusahaan" title="Seminar" actions={<Button onClick={() => setEditingId('new')}>Usulkan seminar</Button>}>
        Usulkan seminar, kuliah tamu, atau kelas karier untuk alumni dan umum. Simpan sebagai draf, lalu ajukan; seminar tampil di halaman publik setelah admin kampus menyetujuinya.
      </PageHeader>
      {(act.error ?? exporting.error) && <div className="mb-3"><Notice tone="error">{((act.error ?? exporting.error) as Error).message}</Notice></div>}

      {query.isPending ? (
        <Loading what="seminar" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !all.length ? (
        <EmptyState title="Belum ada usulan seminar" action={<Button onClick={() => setEditingId('new')}>Usulkan seminar</Button>}>
          Lengkapi jadwal, lokasi atau tautan daring, dan flyer, lalu ajukan untuk diverifikasi.
        </EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[920px]">
            <thead>
              <tr>
                <th className="w-16"><span className="sr-only">Flyer</span></th>
                <th>Seminar</th>
                <th>Waktu</th>
                <th className="text-right">Pendaftar</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {all.map((s) => {
                const busy = act.isPending && act.variables?.id === s.id;
                const editable = s.status === 'draft' || s.status === 'rejected';
                return (
                  <tr key={s.id}>
                    <td><FlyerThumb url={s.flyerUrl} /></td>
                    <th scope="row" className="font-normal">
                      <span className="block font-medium text-ink">{s.title}</span>
                      <span className="block text-caption text-steel">{seminarModeLabel[s.mode]}{s.location ? ` · ${s.location}` : ''}</span>
                      {s.status === 'rejected' && s.reviewNote && <span className="mt-1 block text-caption text-error">Ditolak: {s.reviewNote}</span>}
                      {s.status === 'pending' && s.submittedAt && <span className="mt-1 block text-caption text-steel">Diajukan {formatDateTime(s.submittedAt)}</span>}
                    </th>
                    <td className="whitespace-nowrap">{formatDateTime(s.startsAt)}</td>
                    <td className="text-right tabular-nums">{s.status === 'published' ? `${s.registered}${s.quota ? ` / ${s.quota}` : ''}` : '—'}</td>
                    <td><SeminarPhaseBadge phase={s.phase} /></td>
                    <td className="text-right">
                      <RowActions>
                        {editable && <IconButton icon="pencil" label="Ubah usulan" onClick={() => setEditingId(s.id)} />}
                        {editable && (
                          <IconButton
                            icon="send"
                            label={s.status === 'rejected' ? 'Ajukan ulang' : 'Ajukan verifikasi'}
                            tone="primary"
                            busy={busy}
                            onClick={() => act.mutate({ id: s.id, action: 'submit' })}
                          />
                        )}
                        {editable && <IconButton icon="trash" label="Hapus usulan" tone="danger" busy={busy} onClick={() => act.mutate({ id: s.id, action: 'delete' })} />}
                        {s.status === 'pending' && (
                          <ConfirmButton icon="undo" label="Tarik pengajuan" confirmLabel="Ya, tarik" busy={busy} onConfirm={() => act.mutate({ id: s.id, action: 'withdraw' })} />
                        )}
                        {s.registered > 0 && <IconButton icon="users" label="Lihat pendaftar" onClick={() => setViewing(s)} />}
                        {s.registered > 0 && (
                          <IconButton icon="download" label="Ekspor peserta ke Excel" busy={exporting.isPending && exporting.variables?.id === s.id} onClick={() => exporting.mutate(s)} />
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

      <p className="mt-4 text-caption text-steel">Seminar yang sudah disetujui tidak bisa diubah dari sini. Hubungi admin kampus untuk perubahan atau pembatalan.</p>

      <SeminarForm
        base={BASE}
        seminar={editingId ? editing : null}
        onClose={() => setEditingId(null)}
        onSaved={refresh}
        note="Disimpan sebagai draf. Ajukan verifikasi dari daftar setelah data lengkap."
      />
      <RegistrantsModal base={BASE} seminar={viewing} onClose={() => setViewing(null)} />
    </>
  );
}
