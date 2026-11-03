import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { CountStat } from '../../components/stats/StatParts';
import { Badge, Button, EmptyState, ErrorState, Field, Input, Loading, Modal, Mono, Notice, PageHeader, SearchInput, Select, TableWrap } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';

interface Jurusan {
  id: string;
  pddiktiCode: string;
  name: string;
  level: string;
  isActive: boolean;
  _count: { alumni: number; jobPostings: number; adminScopes: number; tracerPeriods: number };
}

const LEVELS = ['D3', 'D4'];
const empty = { pddiktiCode: '', name: '', level: 'D3' };

const usageText = (j: Jurusan) =>
  [
    j._count.alumni && `${j._count.alumni} alumni`,
    j._count.jobPostings && `${j._count.jobPostings} lowongan`,
    j._count.adminScopes && `${j._count.adminScopes} cakupan admin`,
    j._count.tracerPeriods && `${j._count.tracerPeriods} periode tracer`,
  ]
    .filter(Boolean)
    .join(', ');

/** Kelola jurusan (= program studi). Jurusan yang sudah dipakai tidak bisa dihapus, hanya dinonaktifkan. */
export function JurusanPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['m-programs'], queryFn: () => get<Jurusan[]>('/super-admin/study-programs') });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['m-programs'] });
    queryClient.invalidateQueries({ queryKey: ['study-programs'] });
  };

  const [form, setForm] = useState(empty);
  const [modal, setModal] = useState<{ mode: 'add' } | { mode: 'edit'; jurusan: Jurusan } | null>(null);
  const [deleting, setDeleting] = useState<Jurusan | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'semua' | 'aktif' | 'nonaktif'>('semua');
  const [done, setDone] = useState<string | null>(null);
  const editing = modal?.mode === 'edit' ? modal.jurusan : null;

  const save = useMutation({
    mutationFn: () => (editing ? put<Jurusan>(`/super-admin/study-programs/${editing.id}`, { ...form, isActive: editing.isActive }) : post<Jurusan>('/super-admin/study-programs', form)),
    onSuccess: (saved) => {
      setDone(editing ? `Perubahan ${saved.level} ${saved.name} disimpan.` : `${saved.level} ${saved.name} ditambahkan.`);
      setModal(null);
      refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (j: Jurusan) => put<Jurusan>(`/super-admin/study-programs/${j.id}`, { pddiktiCode: j.pddiktiCode, name: j.name, level: j.level, isActive: !j.isActive }),
    onSuccess: (saved) => {
      setDone(`${saved.level} ${saved.name} ${saved.isActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`);
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (j: Jurusan) => del(`/super-admin/study-programs/${j.id}`).then(() => j),
    onSuccess: (j) => {
      setDone(`${j.level} ${j.name} dihapus.`);
      setDeleting(null);
      refresh();
    },
  });

  const data = list.data ?? [];
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.filter(
      (j) => (!needle || `${j.pddiktiCode} ${j.level} ${j.name}`.toLowerCase().includes(needle)) && (status === 'semua' || (status === 'aktif') === j.isActive),
    );
  }, [data, q, status]);

  const openAdd = () => {
    setForm(empty);
    save.reset();
    setDone(null);
    setModal({ mode: 'add' });
  };
  const openEdit = (j: Jurusan) => {
    setForm({ pddiktiCode: j.pddiktiCode, name: j.name, level: j.level });
    save.reset();
    setDone(null);
    setModal({ mode: 'edit', jurusan: j });
  };
  const onSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    save.mutate();
  };
  const formValid = form.pddiktiCode.length === 5 && form.name.trim().length >= 3;
  const pageError = (toggle.error ?? null) as Error | null;

  return (
    <>
      <PageHeader eyebrow="Sistem" title="Jurusan" actions={<Button onClick={openAdd}>Tambah jurusan</Button>}>
        Politeknik TEDC tidak memakai fakultas: setiap jurusan adalah satu program studi. Kode PDDikti dipakai di impor alumni dan ekspor Kemdiktisaintek.
      </PageHeader>

      {list.isPending ? (
        <Loading what="jurusan" />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <CountStat variant="tile" value={data.filter((j) => j.isActive).length} label="Jurusan aktif" tone="brand" />
            <CountStat variant="tile" value={data.filter((j) => !j.isActive).length} label="Jurusan nonaktif" hint="Tidak muncul di pilihan impor & lowongan" />
            <CountStat variant="tile" value={data.reduce((t, j) => t + j._count.alumni, 0)} label="Alumni terdata" />
          </div>

          <div className="mt-6" aria-live="polite">
            {done && !pageError && <div className="mb-4"><Notice tone="success">{done}</Notice></div>}
            {pageError && <div className="mb-4"><Notice tone="error">{pageError.message}</Notice></div>}
          </div>

          <div className="mb-3 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 sm:flex-row sm:items-center">
            <label htmlFor="cari-jurusan" className="sr-only">Cari jurusan</label>
            <SearchInput id="cari-jurusan" placeholder="Cari kode atau nama jurusan" value={q} onChange={(e) => setQ(e.target.value)} className="flex-1" />
            <label htmlFor="status-jurusan" className="sr-only">Status</label>
            <Select id="status-jurusan" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="sm:w-48">
              <option value="semua">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </Select>
          </div>

          {data.length === 0 ? (
            <EmptyState title="Belum ada jurusan" action={<Button onClick={openAdd}>Tambah jurusan</Button>}>
              Tambahkan jurusan sebelum mengimpor data alumni.
            </EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState title="Tidak ada jurusan yang cocok">Ubah kata kunci atau filter status.</EmptyState>
          ) : (
            <TableWrap>
              <table className="data-table min-w-[860px]">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>Jurusan</th>
                    <th className="text-right">Alumni</th>
                    <th className="text-right">Lowongan</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((j) => {
                    const usage = usageText(j);
                    return (
                      <tr key={j.id}>
                        <td><Mono>{j.pddiktiCode}</Mono></td>
                        <th scope="row" className="font-normal">
                          <span className="block font-medium text-ink">{j.level} {j.name}</span>
                          <span className="block text-caption text-steel">{usage ? `Dipakai ${usage}` : 'Belum dipakai'}</span>
                        </th>
                        <td className="text-right tabular-nums">{j._count.alumni}</td>
                        <td className="text-right tabular-nums">{j._count.jobPostings}</td>
                        <td>{j.isActive ? <Badge tone="success">Aktif</Badge> : <Badge>Nonaktif</Badge>}</td>
                        <td className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" onClick={() => openEdit(j)}>Ubah</Button>
                            <Button variant="ghost" busy={toggle.isPending && toggle.variables?.id === j.id} onClick={() => toggle.mutate(j)}>
                              {j.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                            {!usage && (
                              <Button variant="ghost" className="text-error" onClick={() => { remove.reset(); setDone(null); setDeleting(j); }}>
                                Hapus
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
          )}
        </>
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={editing ? `Ubah ${editing.level} ${editing.name}` : 'Tambah jurusan'}
        description={editing ? 'Alumni dan lowongan tetap terhubung ke jurusan ini.' : 'Kode jurusan yang pernah dihapus akan dipulihkan dengan data baru ini.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>Batal</Button>
            <Button busy={save.isPending} disabled={!formValid} onClick={() => onSubmit()}>{editing ? 'Simpan perubahan' : 'Tambah jurusan'}</Button>
          </>
        }
      >
        <form className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]" onSubmit={onSubmit} noValidate>
          <Field label="Kode PDDikti" hint="5 digit angka" required>
            {(p) => <Input {...p} autoFocus inputMode="numeric" maxLength={5} placeholder="21401" value={form.pddiktiCode} onChange={(e) => setForm({ ...form, pddiktiCode: e.target.value.replace(/\D/g, '') })} />}
          </Field>
          <Field label="Jenjang" required>
            {(p) => (
              <Select {...p} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </Select>
            )}
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nama jurusan" hint="Tanpa jenjang, contoh: Teknik Mesin" required>
              {(p) => <Input {...p} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
            </Field>
          </div>
          <button type="submit" hidden />
        </form>
        {save.error && <div className="mt-4"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
      </Modal>

      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Hapus jurusan?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>Batal</Button>
            <Button variant="danger" busy={remove.isPending} onClick={() => deleting && remove.mutate(deleting)}>Ya, hapus</Button>
          </>
        }
      >
        {deleting && (
          <p className="text-body-md text-charcoal">
            <span className="font-medium text-ink">{deleting.level} {deleting.name}</span> (<Mono>{deleting.pddiktiCode}</Mono>) hilang dari daftar. Menambah kode yang sama lagi akan memulihkannya.
          </p>
        )}
        {remove.error && <div className="mt-4"><Notice tone="error">{(remove.error as Error).message}</Notice></div>}
      </Modal>
    </>
  );
}
