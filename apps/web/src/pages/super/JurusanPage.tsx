import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { CountStat } from '../../components/stats/StatParts';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Loading, Modal, Mono, Notice, PageHeader, SearchInput, Select, TableWrap } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';

interface Prodi {
  id: string;
  pddiktiCode: string;
  name: string;
  level: string;
  isActive: boolean;
  department: { id: string; name: string } | null;
  _count: { alumni: number; jobPostings: number; adminScopes: number; tracerPeriods: number };
}

interface Jurusan {
  id: string;
  name: string;
  code: string | null;
  isActive: boolean;
  studyPrograms: { id: string; name: string; level: string; isActive: boolean }[];
  _count: { adminScopes: number };
}

const LEVELS = ['D3', 'D4'];
const emptyProdi = { pddiktiCode: '', name: '', level: 'D3', departmentId: '' };
const emptyJurusan = { name: '', code: '' };

const usageText = (j: Prodi) =>
  [
    j._count.alumni && `${j._count.alumni} alumni`,
    j._count.jobPostings && `${j._count.jobPostings} lowongan`,
    j._count.adminScopes && `${j._count.adminScopes} cakupan admin`,
    j._count.tracerPeriods && `${j._count.tracerPeriods} periode tracer`,
  ]
    .filter(Boolean)
    .join(', ');

/**
 * Jurusan menaungi satu atau lebih program studi. Admin bercakupan jurusan (menu Admin & cakupan)
 * otomatis melihat semua prodi di bawah jurusannya. Prodi yang sudah dipakai hanya bisa dinonaktifkan.
 */
export function JurusanPage() {
  const queryClient = useQueryClient();
  const programs = useQuery({ queryKey: ['m-programs'], queryFn: () => get<Prodi[]>('/super-admin/study-programs') });
  const departments = useQuery({ queryKey: ['m-departments'], queryFn: () => get<Jurusan[]>('/super-admin/departments') });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['m-programs'] });
    queryClient.invalidateQueries({ queryKey: ['m-departments'] });
    queryClient.invalidateQueries({ queryKey: ['study-programs'] });
  };

  const [done, setDone] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [prodiModal, setProdiModal] = useState<{ mode: 'add'; departmentId?: string } | { mode: 'edit'; prodi: Prodi } | null>(null);
  const [jurusanModal, setJurusanModal] = useState<{ mode: 'add' } | { mode: 'edit'; jurusan: Jurusan } | null>(null);
  const [deletingProdi, setDeletingProdi] = useState<Prodi | null>(null);
  const [deletingJurusan, setDeletingJurusan] = useState<Jurusan | null>(null);

  const toggle = useMutation({
    mutationFn: (j: Prodi) =>
      put<Prodi>(`/super-admin/study-programs/${j.id}`, {
        pddiktiCode: j.pddiktiCode,
        name: j.name,
        level: j.level,
        departmentId: j.department?.id,
        isActive: !j.isActive,
      }),
    onSuccess: (saved) => {
      setDone(`${saved.level} ${saved.name} ${saved.isActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`);
      refresh();
    },
  });

  const allProdi = programs.data ?? [];
  const allJurusan = departments.data ?? [];
  const unassigned = allProdi.filter((p) => !p.department);
  const needle = q.trim().toLowerCase();
  const matchProdi = (p: Prodi) => !needle || `${p.pddiktiCode} ${p.level} ${p.name} ${p.department?.name ?? ''}`.toLowerCase().includes(needle);
  const visibleJurusan = useMemo(
    () => allJurusan.filter((d) => !needle || d.name.toLowerCase().includes(needle) || allProdi.some((p) => p.department?.id === d.id && matchProdi(p))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allJurusan, allProdi, needle],
  );
  const pageError = (toggle.error ?? null) as Error | null;

  const openAddProdi = (departmentId?: string) => {
    setDone(null);
    setProdiModal({ mode: 'add', departmentId });
  };

  return (
    <>
      <PageHeader
        eyebrow="Sistem"
        title="Jurusan & program studi"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => { setDone(null); setJurusanModal({ mode: 'add' }); }}>Tambah jurusan</Button>
            <Button disabled={!allJurusan.length} onClick={() => openAddProdi()}>Tambah prodi</Button>
          </div>
        }
      >
        Tambahkan jurusan dulu, lalu program studi di bawahnya (satu jurusan menaungi satu prodi atau lebih). Admin dengan cakupan jurusan otomatis melihat semua prodi di jurusannya. Kode PDDikti prodi dipakai di impor alumni dan ekspor Kemdiktisaintek.
      </PageHeader>

      {programs.isPending || departments.isPending ? (
        <Loading what="jurusan" />
      ) : programs.isError || departments.isError ? (
        <ErrorState error={programs.error ?? departments.error} retry={() => { programs.refetch(); departments.refetch(); }} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <CountStat variant="tile" value={allJurusan.length} label="Jurusan" tone="brand" />
            <CountStat variant="tile" value={allProdi.filter((p) => p.isActive).length} label="Prodi aktif" />
            <CountStat variant="tile" value={unassigned.length} label="Prodi tanpa jurusan" hint={unassigned.length ? 'Perlu dikelompokkan' : undefined} />
            <CountStat variant="tile" value={allProdi.reduce((t, p) => t + p._count.alumni, 0)} label="Alumni terdata" />
          </div>

          <div className="mt-6" aria-live="polite">
            {done && !pageError && <div className="mb-4"><Notice tone="success">{done}</Notice></div>}
            {pageError && <div className="mb-4"><Notice tone="error">{pageError.message}</Notice></div>}
          </div>

          {!allJurusan.length && (
            <div className="mb-6">
              <EmptyState title="Belum ada jurusan" action={<Button onClick={() => setJurusanModal({ mode: 'add' })}>Tambah jurusan</Button>}>
                Buat jurusan terlebih dulu, lalu tambahkan atau pindahkan program studi ke dalamnya.
              </EmptyState>
            </div>
          )}

          {unassigned.length > 0 && (
            <div className="mb-6">
              <Notice tone="warn" title={`${unassigned.length} program studi belum masuk jurusan`}>
                Prodi ini tetap bisa dipakai, tetapi tidak tercakup admin jurusan mana pun. Pilih jurusannya lewat tombol Ubah di bawah.
              </Notice>
              <ProdiTable
                className="mt-3"
                rows={unassigned.filter(matchProdi)}
                onEdit={(p) => { setDone(null); setProdiModal({ mode: 'edit', prodi: p }); }}
                onToggle={(p) => toggle.mutate(p)}
                toggling={toggle.isPending ? toggle.variables?.id : undefined}
                onDelete={(p) => { setDone(null); setDeletingProdi(p); }}
              />
            </div>
          )}

          {allJurusan.length > 0 && (
            <div className="mb-4 rounded-xl border border-hairline bg-panel p-3">
              <label htmlFor="cari-jurusan" className="sr-only">Cari jurusan atau prodi</label>
              <SearchInput id="cari-jurusan" placeholder="Cari jurusan, prodi, atau kode PDDikti" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}

          <div className="flex flex-col gap-6">
            {visibleJurusan.map((d) => {
              const rows = allProdi.filter((p) => p.department?.id === d.id);
              return (
                <Card key={d.id}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h2 className="text-h5">
                        Jurusan {d.name} {d.code && <Mono>{d.code}</Mono>}
                      </h2>
                      <p className="mt-1 text-body-sm text-steel">
                        {rows.length} program studi
                        {d._count.adminScopes > 0 && ` · ${d._count.adminScopes} admin bercakupan jurusan ini`}
                      </p>
                    </div>
                    <RowActions>
                      <IconButton icon="plus" label="Tambah prodi di jurusan ini" tone="primary" onClick={() => openAddProdi(d.id)} />
                      <IconButton icon="pencil" label="Ubah jurusan" onClick={() => { setDone(null); setJurusanModal({ mode: 'edit', jurusan: d }); }} />
                      {!rows.length && !d._count.adminScopes && (
                        <IconButton icon="trash" label="Hapus jurusan" tone="danger" onClick={() => { setDone(null); setDeletingJurusan(d); }} />
                      )}
                    </RowActions>
                  </div>
                  {rows.length ? (
                    <ProdiTable
                      className="mt-4"
                      rows={rows.filter((p) => !needle || d.name.toLowerCase().includes(needle) || matchProdi(p))}
                      onEdit={(p) => { setDone(null); setProdiModal({ mode: 'edit', prodi: p }); }}
                      onToggle={(p) => toggle.mutate(p)}
                      toggling={toggle.isPending ? toggle.variables?.id : undefined}
                      onDelete={(p) => { setDone(null); setDeletingProdi(p); }}
                    />
                  ) : (
                    <p className="mt-4 text-body-sm text-warn">Jurusan ini belum menaungi prodi. Tambahkan minimal satu prodi agar bisa dipakai sebagai cakupan admin.</p>
                  )}
                </Card>
              );
            })}
            {allJurusan.length > 0 && !visibleJurusan.length && <EmptyState title="Tidak ada jurusan atau prodi yang cocok">Ubah kata kunci pencarian.</EmptyState>}
          </div>
        </>
      )}

      <ProdiModal state={prodiModal} departments={allJurusan} onClose={() => setProdiModal(null)} onSaved={(msg) => { setDone(msg); setProdiModal(null); refresh(); }} />
      <JurusanModal state={jurusanModal} onClose={() => setJurusanModal(null)} onSaved={(msg) => { setDone(msg); setJurusanModal(null); refresh(); }} />
      <DeleteModal
        title="Hapus program studi?"
        open={!!deletingProdi}
        onClose={() => setDeletingProdi(null)}
        run={() => del(`/super-admin/study-programs/${deletingProdi!.id}`)}
        onDone={() => { setDone(`${deletingProdi!.level} ${deletingProdi!.name} dihapus.`); setDeletingProdi(null); refresh(); }}
      >
        {deletingProdi && (
          <>
            <span className="font-medium text-ink">{deletingProdi.level} {deletingProdi.name}</span> (<Mono>{deletingProdi.pddiktiCode}</Mono>) hilang dari daftar. Menambah kode yang sama lagi akan memulihkannya.
          </>
        )}
      </DeleteModal>
      <DeleteModal
        title="Hapus jurusan?"
        open={!!deletingJurusan}
        onClose={() => setDeletingJurusan(null)}
        run={() => del(`/super-admin/departments/${deletingJurusan!.id}`)}
        onDone={() => { setDone(`Jurusan ${deletingJurusan!.name} dihapus.`); setDeletingJurusan(null); refresh(); }}
      >
        {deletingJurusan && <>Jurusan <span className="font-medium text-ink">{deletingJurusan.name}</span> belum menaungi prodi dan akan dihapus permanen.</>}
      </DeleteModal>
    </>
  );
}

function ProdiTable({
  rows,
  onEdit,
  onToggle,
  onDelete,
  toggling,
  className,
}: {
  rows: Prodi[];
  onEdit: (p: Prodi) => void;
  onToggle: (p: Prodi) => void;
  onDelete: (p: Prodi) => void;
  toggling?: string;
  className?: string;
}) {
  if (!rows.length) return <p className={`${className ?? ''} text-body-sm text-steel`}>Tidak ada prodi yang cocok.</p>;
  return (
    <div className={className}>
      <TableWrap>
        <table className="data-table min-w-[820px]">
          <thead>
            <tr>
              <th>Kode</th>
              <th>Program studi</th>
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
                    <RowActions>
                      <IconButton icon="pencil" label="Ubah prodi" onClick={() => onEdit(j)} />
                      <IconButton
                        icon={j.isActive ? 'ban' : 'unlock'}
                        label={!j.department ? 'Pilih jurusan dulu lewat Ubah' : j.isActive ? 'Nonaktifkan prodi' : 'Aktifkan prodi'}
                        disabled={!j.department}
                        busy={toggling === j.id}
                        onClick={() => onToggle(j)}
                      />
                      {!usage && <IconButton icon="trash" label="Hapus prodi" tone="danger" onClick={() => onDelete(j)} />}
                    </RowActions>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}

function ProdiModal({
  state,
  departments,
  onClose,
  onSaved,
}: {
  state: { mode: 'add'; departmentId?: string } | { mode: 'edit'; prodi: Prodi } | null;
  departments: Jurusan[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const editing = state?.mode === 'edit' ? state.prodi : null;
  const [form, setForm] = useState(emptyProdi);
  const [openedFor, setOpenedFor] = useState<unknown>(null);
  // Isi ulang form setiap modal dibuka untuk prodi/jurusan lain.
  if (state && openedFor !== state) {
    setOpenedFor(state);
    setForm(
      editing
        ? { pddiktiCode: editing.pddiktiCode, name: editing.name, level: editing.level, departmentId: editing.department?.id ?? '' }
        : { ...emptyProdi, departmentId: state.mode === 'add' ? (state.departmentId ?? (departments.length === 1 ? departments[0]!.id : '')) : '' },
    );
  }
  const save = useMutation({
    mutationFn: () => (editing ? put<Prodi>(`/super-admin/study-programs/${editing.id}`, { ...form, isActive: editing.isActive }) : post<Prodi>('/super-admin/study-programs', form)),
    onSuccess: (saved) => onSaved(editing ? `Perubahan ${saved.level} ${saved.name} disimpan.` : `${saved.level} ${saved.name} ditambahkan.`),
  });
  const close = () => {
    save.reset();
    onClose();
  };
  const valid = form.pddiktiCode.length === 5 && form.name.trim().length >= 3 && !!form.departmentId;
  const onSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (valid) save.mutate();
  };

  return (
    <Modal
      open={!!state}
      onClose={close}
      title={editing ? `Ubah ${editing.level} ${editing.name}` : 'Tambah program studi'}
      description={editing ? 'Alumni dan lowongan tetap terhubung ke prodi ini. Memindah jurusan langsung mengubah cakupan admin jurusan.' : 'Kode prodi yang pernah dihapus akan dipulihkan dengan data baru ini.'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button busy={save.isPending} disabled={!valid} onClick={() => onSubmit()}>{editing ? 'Simpan perubahan' : 'Tambah prodi'}</Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]" onSubmit={onSubmit} noValidate>
        <div className="sm:col-span-2">
          <Field label="Jurusan" hint="Jurusan yang menaungi prodi ini." required>
            {(p) => (
              <Select {...p} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">Pilih jurusan</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Kode PDDikti" hint="5 digit angka" required>
          {(p) => <Input {...p} inputMode="numeric" maxLength={5} placeholder="21401" value={form.pddiktiCode} onChange={(e) => setForm({ ...form, pddiktiCode: e.target.value.replace(/\D/g, '') })} />}
        </Field>
        <Field label="Jenjang" required>
          {(p) => (
            <Select {...p} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
              {LEVELS.map((l) => <option key={l}>{l}</option>)}
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Field label="Nama program studi" hint="Tanpa jenjang, contoh: Teknik Mesin" required>
            {(p) => <Input {...p} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
      {save.error && <div className="mt-4"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
    </Modal>
  );
}

function JurusanModal({
  state,
  onClose,
  onSaved,
}: {
  state: { mode: 'add' } | { mode: 'edit'; jurusan: Jurusan } | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const editing = state?.mode === 'edit' ? state.jurusan : null;
  const [form, setForm] = useState(emptyJurusan);
  const [openedFor, setOpenedFor] = useState<unknown>(null);
  if (state && openedFor !== state) {
    setOpenedFor(state);
    setForm(editing ? { name: editing.name, code: editing.code ?? '' } : emptyJurusan);
  }
  const save = useMutation({
    mutationFn: () => {
      const body = { name: form.name.trim(), code: form.code.trim() || null };
      return editing ? put<Jurusan>(`/super-admin/departments/${editing.id}`, body) : post<Jurusan>('/super-admin/departments', body);
    },
    onSuccess: (saved) => onSaved(editing ? `Jurusan ${saved.name} disimpan.` : `Jurusan ${saved.name} ditambahkan. Lanjutkan dengan menambahkan prodinya.`),
  });
  const close = () => {
    save.reset();
    onClose();
  };
  const valid = form.name.trim().length >= 3;

  return (
    <Modal
      open={!!state}
      onClose={close}
      title={editing ? `Ubah jurusan ${editing.name}` : 'Tambah jurusan'}
      description={editing ? undefined : 'Setelah jurusan dibuat, tambahkan minimal satu program studi di bawahnya.'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button busy={save.isPending} disabled={!valid} onClick={() => valid && save.mutate()}>{editing ? 'Simpan' : 'Tambah jurusan'}</Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
        noValidate
      >
        <Field label="Nama jurusan" hint="Contoh: Teknik Mesin" required>
          {(p) => <Input {...p} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={150} />}
        </Field>
        <Field label="Kode" hint="Opsional">
          {(p) => <Input {...p} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} maxLength={20} />}
        </Field>
        <button type="submit" hidden />
      </form>
      {save.error && <div className="mt-4"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
    </Modal>
  );
}

function DeleteModal({
  title,
  open,
  onClose,
  run,
  onDone,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  run: () => Promise<unknown>;
  onDone: () => void;
  children: React.ReactNode;
}) {
  const remove = useMutation({ mutationFn: run, onSuccess: onDone });
  return (
    <Modal
      open={open}
      onClose={() => { remove.reset(); onClose(); }}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={() => { remove.reset(); onClose(); }}>Batal</Button>
          <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>Ya, hapus</Button>
        </>
      }
    >
      <p className="text-body-md text-charcoal">{children}</p>
      {remove.error && <div className="mt-4"><Notice tone="error">{(remove.error as Error).message}</Notice></div>}
    </Modal>
  );
}
