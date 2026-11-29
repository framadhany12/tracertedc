import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Badge, Button, Card, cx, EmptyState, ErrorState, Loading, Mono, Notice, PageHeader } from '../../components/ui';
import { download, get, post, upload } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';

type BatchStatus = 'validating' | 'preview' | 'importing' | 'completed' | 'failed' | 'cancelled';

interface Batch {
  id: string;
  source: 'file';
  status: BatchStatus;
  totalRows: number;
  newRows: number;
  updatedRows: number;
  failedRows: number;
  createdAt: string;
  completedAt: string | null;
}

interface BatchDetail extends Batch {
  sample: { nim: string; name: string; pddiktiCode: string; graduationDate: string; email: string | null; phone: string | null; action: 'new' | 'update'; customPassword: boolean }[];
  errors: { row: number; nim: string; messages: string[] }[];
  customPasswordRows: number;
  defaultPassword: string;
  /** Ringkasan akun setelah impor selesai (batch lama: null). */
  accounts: { created: number; activated: number; kept: number; customPassword: number } | null;
}

const statusLabel: Record<BatchStatus, [string, 'neutral' | 'warn' | 'success' | 'error' | 'info']> = {
  validating: ['Memvalidasi', 'info'],
  preview: ['Menunggu konfirmasi', 'warn'],
  importing: ['Mengimpor', 'info'],
  completed: ['Selesai', 'success'],
  failed: ['Gagal', 'error'],
  cancelled: ['Dibatalkan', 'neutral'],
};

export function ImportPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const batches = useQuery({
    queryKey: ['import-batches'],
    queryFn: () => get<Batch[]>('/admin/import-batches'),
    refetchInterval: (q) => (q.state.data?.some((b) => b.status === 'validating' || b.status === 'importing') ? 2000 : false),
  });
  const send = useMutation({
    mutationFn: () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error('Pilih file .xlsx atau .csv.');
      const fd = new FormData();
      fd.append('file', file);
      return upload<Batch>('/admin/import-batches', fd);
    },
    onSuccess: (b) => {
      if (fileRef.current) fileRef.current.value = '';
      setFileName(null);
      setOpenId(b.id);
      queryClient.invalidateQueries({ queryKey: ['import-batches'] });
    },
  });
  const tmpl = useMutation({ mutationFn: () => download('/admin/import-template', 'template-impor-alumni.xlsx') });

  return (
    <>
      <PageHeader eyebrow="Alumni" title="Impor data alumni">
        Unggah data lulusan dari Excel atau CSV. Sistem memvalidasi setiap baris dan menampilkan pratinjau sebelum data disimpan. Impor ulang NIM yang sama memperbarui data tanpa membuat akun ganda.
      </PageHeader>

      <div className="mb-4">
        <Notice tone="info" title="Akun alumni langsung dibuat saat impor">
          Setiap alumni hasil impor mendapat akun aktif. <strong>Username: NIM</strong> (atau email), <strong>sandi awal: <Mono>poltektedc123</Mono></strong>, atau isi kolom
          {' '}<Mono>password</Mono> di template untuk sandi awal per alumni. Alumni wajib mengganti sandi saat login pertama. Akun yang sudah aktif tidak diubah sandinya.
        </Notice>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <h2 className="text-h5">Unggah file</h2>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              send.mutate();
            }}
          >
            <label
              htmlFor="file-impor"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files[0];
                if (!file || !fileRef.current) return;
                const dt = new DataTransfer();
                dt.items.add(file);
                fileRef.current.files = dt.files;
                setFileName(file.name);
                send.reset();
              }}
              className={cx(
                'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors focus-within:border-brand-strong hover:border-brand-strong hover:bg-brand-soft/40',
                dragging ? 'border-brand-strong bg-brand-soft/60' : 'border-hairline bg-surface-soft',
              )}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-8 w-8 text-brand-strong" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V5M7 10l5-5 5 5M4 19h16" /></svg>
              <span className="text-body-md font-medium text-ink">{fileName ?? 'Pilih file .xlsx atau .csv'}</span>
              <span className="text-caption text-steel">{fileName ? 'Klik untuk mengganti file' : 'Klik di sini atau seret file ke area ini · maksimal 20 MB'}</span>
              <input
                id="file-impor"
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv"
                className="sr-only"
                onChange={(e) => {
                  setFileName(e.target.files?.[0]?.name ?? null);
                  send.reset();
                }}
              />
            </label>
            {send.error && <Notice tone="error">{(send.error as Error).message}</Notice>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" busy={tmpl.isPending} onClick={() => tmpl.mutate()}>Unduh template</Button>
              <Button type="submit" busy={send.isPending} disabled={!fileName}>Unggah & validasi</Button>
            </div>
          </form>
        </Card>
        <Card>
          <h2 className="text-h5">Langkah impor</h2>
          <ol className="mt-4 flex flex-col gap-4">
            {[
              ['Unduh template', 'Isi satu baris per lulusan. Kode prodi memakai kode di menu Jurusan. Kolom password opsional: kosongkan untuk sandi awal bawaan.'],
              ['Unggah & validasi', 'Setiap baris dicek: NIM, kode prodi dalam cakupan Anda, tanggal lulus, email, dan nomor HP.'],
              ['Tinjau pratinjau', 'Lihat baris baru, baris yang memperbarui data lama, dan baris error beserta alasannya.'],
              ['Konfirmasi', 'Baris valid disimpan dan akun alumni langsung aktif. Baris error bisa diunduh untuk diperbaiki lalu diunggah ulang.'],
            ].map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-caption font-semibold text-brand-deep">{i + 1}</span>
                <span>
                  <span className="block text-body-sm font-medium text-ink">{t}</span>
                  <span className="block text-caption text-steel">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <section className="mt-10" aria-labelledby="batches-title">
        <h2 id="batches-title" className="text-h5">Riwayat impor</h2>
        {batches.isPending ? (
          <Loading what="riwayat impor" />
        ) : batches.isError ? (
          <ErrorState error={batches.error} retry={() => batches.refetch()} />
        ) : !batches.data.length ? (
          <EmptyState title="Belum ada impor">Unggah file pertama di atas.</EmptyState>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {batches.data.map((b) => (
              <li key={b.id} className="rounded-xl border border-hairline bg-panel">
                <button type="button" aria-expanded={openId === b.id} onClick={() => setOpenId(openId === b.id ? null : b.id)} className="flex w-full flex-col gap-2 p-4 text-left sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="text-body-md font-medium text-ink">Impor #{b.id}</span>
                    <span className="block text-body-sm text-steel">{formatDateTime(b.createdAt)} · {b.totalRows} baris · {b.newRows} baru · {b.updatedRows} diperbarui · {b.failedRows} error</span>
                  </span>
                  <Badge tone={statusLabel[b.status][1]}>{statusLabel[b.status][0]}</Badge>
                </button>
                {openId === b.id && <BatchDetailView id={b.id} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function BatchDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ['import-batch', id],
    queryFn: () => get<BatchDetail>(`/admin/import-batches/${id}`),
    refetchInterval: (q) => (q.state.data && ['validating', 'importing'].includes(q.state.data.status) ? 1500 : false),
  });
  const act = useMutation({
    mutationFn: (kind: 'confirm' | 'cancel') => post(`/admin/import-batches/${id}/${kind}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['import-batch', id] });
      queryClient.invalidateQueries({ queryKey: ['import-batches'] });
    },
  });
  const errs = useMutation({ mutationFn: () => download(`/admin/import-batches/${id}/errors`, `error-impor-${id}.xlsx`) });

  if (detail.isPending) return <div className="px-4 pb-4"><Loading what="pratinjau" /></div>;
  if (detail.isError) return <div className="px-4 pb-4"><ErrorState error={detail.error} /></div>;
  const d = detail.data;

  return (
    <div className="border-t border-hairline-soft p-4">
      {d.status === 'validating' && <p className="text-body-sm text-steel" role="status">Memvalidasi baris…</p>}
      {d.status === 'importing' && <p className="text-body-sm text-steel" role="status">Menyimpan data alumni…</p>}
      {d.sample.length > 0 && (
        <>
          <p className="eyebrow mb-2">Contoh baris valid (maks 20)</p>
          <div className="relative overflow-x-auto">
            <table className="data-table min-w-[720px]">
              <thead><tr><th className="font-medium">NIM</th><th className="font-medium">Nama</th><th className="font-medium">Prodi</th><th className="font-medium">Lulus</th><th className="font-medium">Sandi awal</th><th className="font-medium">Aksi</th></tr></thead>
              <tbody>
                {d.sample.map((r) => (
                  <tr key={r.nim + r.pddiktiCode}>
                    <td><Mono>{r.nim}</Mono></td>
                    <td>{r.name}{!r.email && !r.phone && <span className="ml-2"><Badge tone="warn">Tanpa kontak</Badge></span>}</td>
                    <td><Mono>{r.pddiktiCode}</Mono></td>
                    <td>{formatDate(r.graduationDate)}</td>
                    <td>{r.customPassword ? <Badge tone="info">Dari file</Badge> : <span className="text-steel">Bawaan</span>}</td>
                    <td>{r.action === 'new' ? 'Baru' : 'Perbarui'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {d.errors.length > 0 && (
        <div className="mt-4">
          <p className="eyebrow mb-2">Baris bermasalah ({d.failedRows})</p>
          <ul className="flex flex-col gap-1 text-body-sm">
            {d.errors.slice(0, 10).map((e) => (
              <li key={e.row}><span className="text-steel">Baris {e.row}{e.nim && ` (${e.nim})`}:</span> <span className="text-error">{e.messages.join('; ')}</span></li>
            ))}
          </ul>
          <Button className="mt-3" variant="ghost" busy={errs.isPending} onClick={() => errs.mutate()}>Unduh laporan error lengkap</Button>
        </div>
      )}
      {act.error && <div className="mt-3"><Notice tone="error">{(act.error as Error).message}</Notice></div>}
      {d.status === 'preview' && (d.newRows > 0 || d.updatedRows > 0) && (
        <p className="mt-4 text-body-sm text-steel">
          Akun baru memakai sandi awal <Mono>{d.defaultPassword}</Mono>
          {d.customPasswordRows > 0 && <>, kecuali {d.customPasswordRows} baris yang mengisi kolom password</>}. Akun yang sudah aktif tidak diubah.
        </p>
      )}
      {d.status === 'preview' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button busy={act.isPending && act.variables === 'confirm'} disabled={!d.newRows && !d.updatedRows} onClick={() => act.mutate('confirm')}>
            Konfirmasi impor {d.newRows + d.updatedRows} baris
          </Button>
          <Button variant="ghost" busy={act.isPending && act.variables === 'cancel'} onClick={() => act.mutate('cancel')}>Batalkan</Button>
        </div>
      )}
      {d.status === 'completed' && (
        <div className="mt-3">
          <Notice tone="success" title="Data tersimpan">
            {d.accounts ? (
              <>
                {d.accounts.created} akun baru dibuat
                {d.accounts.activated > 0 && <>, {d.accounts.activated} akun diaktifkan</>}
                {d.accounts.kept > 0 && <>, {d.accounts.kept} akun aktif tidak diubah</>}. Alumni masuk dengan NIM dan sandi awal{' '}
                <Mono>{d.defaultPassword}</Mono>
                {d.accounts.customPassword > 0 && <> ({d.accounts.customPassword} alumni memakai sandi dari file)</>}, lalu wajib menggantinya.
              </>
            ) : (
              'Impor selesai.'
            )}
          </Notice>
        </div>
      )}
    </div>
  );
}
