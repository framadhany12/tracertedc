import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconButton, RowActions } from '../../components/IconButton';
import { MoneyInput } from '../../components/MoneyInput';
import { Badge, Button, Card, Checkbox, cx, EmptyState, ErrorState, Field, Input, Loading, Modal, Mono, Notice, PageHeader, SearchInput, Select, TableWrap, Textarea } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime, percent, rupiah } from '../../lib/format';

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div role="group" aria-label="Bagian" className="mb-6 flex gap-1 relative overflow-x-auto border-b border-hairline">
      {items.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cx('min-h-11 shrink-0 border-b-2 px-4 text-body-sm', value === v ? 'border-ink font-medium text-ink' : 'border-transparent text-steel hover:text-ink')}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Failure({ error }: { error: unknown }) {
  return error ? <div className="mt-3"><Notice tone="error">{(error as Error).message}</Notice></div> : null;
}

// ---------------------------------------------------------------- dasbor (G1)

interface Dashboard {
  period: { id: string; name: string } | null;
  perProgram: { name: string; total: number; selesai: number; iku1: number }[];
  recruitment: { companies: number; pendingCompanies: number; jobs: number; applications: number; hired: number };
  health: { failedMessages: number; failedExports: number };
}

export function SuperDashboardPage() {
  const d = useQuery({ queryKey: ['super-dashboard'], queryFn: () => get<Dashboard>('/super-admin/dashboard'), refetchInterval: 60_000 });
  const failed = useQuery({ queryKey: ['failed-messages'], queryFn: () => get<{ id: string; channel: string; purpose: string; recipient: string; errorMessage: string | null; createdAt: string; user: { name: string } | null }[]>('/super-admin/messages/failed') });
  if (d.isPending) return <Loading what="Dashboard" />;
  if (d.isError) return <ErrorState error={d.error} retry={() => d.refetch()} />;
  const { perProgram, recruitment: r, health: h } = d.data;
  const problems = h.failedMessages + h.failedExports;

  return (
    <>
      <PageHeader eyebrow="Sistem" title="Dashboard universitas">
        {d.data.period ? `Pengisian ${d.data.period.name} per jurusan, rekrutmen portal, dan kesehatan sistem 7 hari terakhir.` : 'Belum ada periode tracer aktif.'}
      </PageHeader>
      {problems > 0 ? (
        <Notice tone="warn" title="Perlu perhatian">
          {[h.failedMessages && `${h.failedMessages} pesan gagal terkirim`, h.failedExports && `${h.failedExports} ekspor gagal`].filter(Boolean).join(' · ')} dalam 7 hari terakhir.
        </Notice>
      ) : (
        <Notice tone="success">Tidak ada pengiriman atau ekspor yang gagal dalam 7 hari terakhir.</Notice>
      )}

      {perProgram.length > 0 && (
        <div className="mt-8 relative overflow-x-auto rounded-xl border border-hairline bg-panel">
          <table className="data-table min-w-[560px]">
            <caption className="sr-only">Pengisian per jurusan</caption>
            <thead>
              <tr><th scope="col" className="font-medium">Jurusan</th><th scope="col" className="text-right font-medium">Target</th><th scope="col" className="text-right font-medium">Response rate</th><th scope="col" className="text-right font-medium">Capaian IKU 1</th></tr>
            </thead>
            <tbody>
              {perProgram.map((f) => (
                <tr key={f.name}>
                  <th scope="row" className="font-medium text-ink">{f.name}</th>
                  <td className="text-right tabular-nums">{f.total}</td>
                  <td className="text-right tabular-nums">{percent(f.selesai, f.total)}% <span className="text-steel">({f.selesai})</span></td>
                  <td className="text-right tabular-nums">{f.selesai ? `${percent(f.iku1, f.selesai)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-8 text-body-md text-charcoal">
        Portal rekrutmen: {r.companies} perusahaan terverifikasi ({r.pendingCompanies} menunggu), {r.jobs} lowongan tayang, {r.applications} lamaran, {r.hired} alumni diterima.
      </p>

      {failed.data && failed.data.length > 0 && (
        <section className="mt-10">
          <h2 className="text-h5">Pesan gagal terkirim</h2>
          <ul className="mt-3 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
            {failed.data.slice(0, 20).map((m) => (
              <li key={m.id} className="p-3 text-body-sm"><span className="text-ink">{m.user?.name ?? m.recipient}</span> · {m.channel} · {m.purpose} · {formatDateTime(m.createdAt)}<span className="block text-error">{m.errorMessage}</span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- master data (A1)

type MasterTab = 'skills' | 'salaries' | 'wages';

export function MasterDataPage() {
  const [tab, setTab] = useState<MasterTab>('skills');
  return (
    <>
      <PageHeader eyebrow="Sistem" title="Master data">
        Keahlian, rentang gaji, dan UMP. Jurusan dikelola di menu <Link to="/super/jurusan" className="font-medium text-brand-strong underline underline-offset-4">Jurusan</Link>.
      </PageHeader>
      <Tabs value={tab} onChange={setTab} items={[['skills', 'Keahlian'], ['salaries', 'Rentang gaji'], ['wages', 'UMP']]} />
      {tab === 'skills' && <SkillsTab />}
      {tab === 'salaries' && <SalariesTab />}
      {tab === 'wages' && <WagesTab />}
    </>
  );
}

function useCrud(key: string, path: string) {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: [key], queryFn: () => get<any[]>(path) });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: ['study-programs'] });
    queryClient.invalidateQueries({ queryKey: ['skills'] });
  };
  const save = useMutation({ mutationFn: ({ id, body }: { id?: string; body: unknown }) => (id ? put(`${path}/${id}`, body) : post(path, body)), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => del(`${path}/${id}`), onSuccess: refresh });
  return { list, save, remove };
}

/** Bilah atas tabel: judul + jumlah di kiri, kontrol (cari/tombol) di kanan. */
function TableToolbar({ title, count, children }: { title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="text-h5">
        {title} {count !== undefined && <span className="text-body-sm font-normal text-steel">· {count}</span>}
      </h2>
      {children && <div className="flex flex-col gap-2 sm:flex-row sm:items-center">{children}</div>}
    </div>
  );
}

function SkillsTab() {
  const { list, save, remove } = useCrud('m-skills', '/super-admin/skills');
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const rows = (list.data ?? []).filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <Card className="mb-6">
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); save.mutate({ body: { name: name.trim() } }, { onSuccess: () => setName('') }); }}>
          <div className="flex-1"><Field label="Keahlian baru" hint="Alumni juga bisa menambah keahlian sendiri dari halaman profil.">{(p) => <Input {...p} placeholder="Contoh: Desain CAD" value={name} onChange={(e) => setName(e.target.value)} />}</Field></div>
          <Button type="submit" busy={save.isPending} disabled={!name.trim()} className="sm:mb-[22px]">Tambah keahlian</Button>
        </form>
        <Failure error={save.error} />
      </Card>
      <TableToolbar title="Daftar keahlian" count={list.data?.length}>
        <label htmlFor="cari-keahlian" className="sr-only">Cari keahlian</label>
        <SearchInput id="cari-keahlian" placeholder="Cari keahlian" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" />
      </TableToolbar>
      {list.isPending ? <Loading what="keahlian" /> : !rows.length ? (
        <EmptyState title={q ? `Tidak ada keahlian "${q}"` : 'Belum ada keahlian'} />
      ) : (
        <TableWrap>
          <table className="data-table min-w-[480px]">
            <thead><tr><th>Keahlian</th><th className="text-right">Dipakai alumni</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id}>
                  <th scope="row" className="font-medium text-ink">{x.name}</th>
                  <td className="text-right tabular-nums">{x._count.alumni}</td>
                  <td className="text-right"><RowActions><IconButton icon="trash" label="Hapus keahlian" tone="danger" busy={remove.isPending && remove.variables === x.id} onClick={() => remove.mutate(x.id)} /></RowActions></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <Failure error={remove.error} />
    </>
  );
}

function SalariesTab() {
  const { list, save, remove } = useCrud('m-salaries', '/super-admin/salary-ranges');
  const empty = { label: '', minAmount: '', maxAmount: '', kemdiktiCode: '', sortOrder: '0' };
  const [f, setF] = useState(empty);
  const [open, setOpen] = useState(false);
  const submit = () =>
    save.mutate(
      { body: { ...f, maxAmount: f.maxAmount || null, kemdiktiCode: f.kemdiktiCode || undefined, sortOrder: Number(f.sortOrder) } },
      { onSuccess: () => { setF(empty); setOpen(false); } },
    );
  return (
    <>
      <TableToolbar title="Rentang gaji" count={list.data?.length}>
        <Button onClick={() => { save.reset(); setOpen(true); }}>Tambah rentang</Button>
      </TableToolbar>
      <p className="mb-3 text-body-sm text-steel">Kode Kemdikti dipakai kolom ekspor pendapatan. Batas atas kosong = tak terbatas.</p>
      {list.isPending ? <Loading what="rentang gaji" /> : !list.data?.length ? <EmptyState title="Belum ada rentang gaji" /> : (
        <TableWrap>
          <table className="data-table min-w-[640px]">
            <thead><tr><th>Label</th><th className="text-right">Minimum</th><th className="text-right">Maksimum</th><th>Kode Kemdikti</th><th className="text-right">Urutan</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {list.data.map((x) => (
                <tr key={x.id}>
                  <th scope="row" className="font-medium text-ink">{x.label}</th>
                  <td className="text-right tabular-nums">{rupiah(x.minAmount)}</td>
                  <td className="text-right tabular-nums">{x.maxAmount ? rupiah(x.maxAmount) : 'Tak terbatas'}</td>
                  <td>{x.kemdiktiCode ? <Mono>{x.kemdiktiCode}</Mono> : '—'}</td>
                  <td className="text-right tabular-nums">{x.sortOrder}</td>
                  <td className="text-right"><RowActions><IconButton icon="trash" label="Hapus rentang gaji" tone="danger" busy={remove.isPending && remove.variables === x.id} onClick={() => remove.mutate(x.id)} /></RowActions></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <Failure error={remove.error} />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tambah rentang gaji"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Batal</Button>
            <Button busy={save.isPending} disabled={!f.label || !f.minAmount} onClick={submit}>Simpan</Button>
          </>
        }
      >
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="sm:col-span-2"><Field label="Label" required>{(p) => <Input {...p} placeholder="Contoh: Rp3–5 juta" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />}</Field></div>
          <Field label="Minimum" required>{(p) => <MoneyInput {...p} value={f.minAmount} onValueChange={(v) => setF({ ...f, minAmount: v })} />}</Field>
          <Field label="Maksimum" hint="Kosongkan bila tak terbatas">{(p) => <MoneyInput {...p} value={f.maxAmount} onValueChange={(v) => setF({ ...f, maxAmount: v })} />}</Field>
          <Field label="Kode Kemdikti">{(p) => <Input {...p} value={f.kemdiktiCode} onChange={(e) => setF({ ...f, kemdiktiCode: e.target.value })} />}</Field>
          <Field label="Urutan">{(p) => <Input {...p} type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} />}</Field>
          <button type="submit" hidden />
        </form>
        <Failure error={save.error} />
      </Modal>
    </>
  );
}

function WagesTab() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['m-wages'], queryFn: () => get<any[]>('/super-admin/minimum-wages') });
  const [open, setOpen] = useState(false);
  const save = useMutation({ mutationFn: (body: unknown) => put('/super-admin/minimum-wages', body), onSuccess: () => { setOpen(false); queryClient.invalidateQueries({ queryKey: ['m-wages'] }); } });
  const remove = useMutation({ mutationFn: (id: string) => del(`/super-admin/minimum-wages/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['m-wages'] }) });
  const [f, setF] = useState({ province: '', year: String(new Date().getFullYear()), amount: '' });
  const provinces = useQuery({ queryKey: ['regions', 'provinces-id'], queryFn: () => get<{ code: string; name: string }[]>('/master/regions/provinces?country=ID'), staleTime: Infinity });
  const submit = () => save.mutate({ ...f, year: Number(f.year) });
  return (
    <>
      <TableToolbar title="Upah minimum provinsi" count={list.data?.length}>
        <Button onClick={() => { save.reset(); setOpen(true); }}>Tambah UMP</Button>
      </TableToolbar>
      <p className="mb-3 text-body-sm text-steel">UMP dipakai menilai gaji layak IKU 1 (pengali di Pengaturan). Isi dari SK gubernur tiap tahun; provinsi dan tahun yang sama akan diperbarui.</p>
      {list.isPending ? <Loading what="UMP" /> : !list.data?.length ? <EmptyState title="Belum ada data UMP" /> : (
        <TableWrap>
          <table className="data-table min-w-[480px]">
            <thead><tr><th>Provinsi</th><th className="text-right">Tahun</th><th className="text-right">UMP per bulan</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {list.data.map((x) => (
                <tr key={x.id}>
                  <th scope="row" className="font-medium text-ink">{x.province}</th>
                  <td className="text-right tabular-nums">{x.year}</td>
                  <td className="text-right tabular-nums">{rupiah(x.amount)}</td>
                  <td className="text-right"><RowActions><IconButton icon="trash" label="Hapus UMP" tone="danger" busy={remove.isPending && remove.variables === x.id} onClick={() => remove.mutate(x.id)} /></RowActions></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <Failure error={remove.error} />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tambah atau perbarui UMP"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Batal</Button>
            <Button busy={save.isPending} disabled={!f.province || !f.amount} onClick={submit}>Simpan</Button>
          </>
        }
      >
        <form className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px]" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="Provinsi" hint="Dari master wilayah Kemdiktisaintek" required>
            {(p) => (
              <Select {...p} value={f.province} onChange={(e) => setF({ ...f, province: e.target.value })}>
                <option value="">Pilih provinsi</option>
                {provinces.data?.map((x) => {
                  const name = x.name.replace(/^Prov\.\s+/, '');
                  return <option key={x.code} value={name}>{name}</option>;
                })}
              </Select>
            )}
          </Field>
          <Field label="Tahun" required>{(p) => <Input {...p} type="number" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} />}</Field>
          <div className="sm:col-span-2"><Field label="UMP per bulan" required>{(p) => <MoneyInput {...p} value={f.amount} onValueChange={(v) => setF({ ...f, amount: v })} />}</Field></div>
          <button type="submit" hidden />
        </form>
        <Failure error={save.error} />
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- admin & cakupan (A2)

interface AdminRow {
  id: string;
  name: string;
  email: string;
  role: 'super_admin' | 'admin_tracer';
  status: string;
  lastLoginAt: string | null;
  twoFactorConfigured: boolean;
  adminScopes: {
    scopeLevel: ScopeLevel;
    studyProgramId?: string | null;
    departmentId?: string | null;
    studyProgram: { name: string; level: string } | null;
    department: { name: string; studyPrograms: { name: string; level: string }[] } | null;
  }[];
}

type ScopeLevel = 'universitas' | 'jurusan' | 'prodi';
type ScopeInput = { scopeLevel: ScopeLevel; studyProgramId?: string; departmentId?: string };
interface DepartmentOption {
  id: string;
  name: string;
  isActive: boolean;
  studyPrograms: { id: string; name: string; level: string; isActive: boolean }[];
}

/** Cakupan jurusan otomatis mencakup semua prodi yang dinaungi jurusan itu (diatur di menu Jurusan). */
function ScopeEditor({ value, onChange }: { value: ScopeInput[]; onChange: (v: ScopeInput[]) => void }) {
  const programs = useQuery({ queryKey: ['m-programs'], queryFn: () => get<any[]>('/super-admin/study-programs') });
  const departments = useQuery({ queryKey: ['m-departments'], queryFn: () => get<DepartmentOption[]>('/super-admin/departments') });
  const update = (i: number, patch: Partial<ScopeInput>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const usable = (departments.data ?? []).filter((d) => d.studyPrograms.length > 0);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-body-sm font-medium text-ink">Cakupan data</legend>
      {value.map((s, i) => (
        <div key={i} className="grid gap-2 rounded-lg border border-hairline-soft bg-panel-raised p-3 sm:grid-cols-[150px_minmax(0,1fr)_auto] sm:items-end">
          <Field label="Tingkat">
            {(p) => (
              <Select {...p} value={s.scopeLevel} onChange={(e) => update(i, { scopeLevel: e.target.value as ScopeLevel, studyProgramId: undefined, departmentId: undefined })}>
                <option value="universitas">Universitas</option>
                <option value="jurusan">Jurusan</option>
                <option value="prodi">Satu program studi</option>
              </Select>
            )}
          </Field>
          {s.scopeLevel === 'jurusan' ? (
            <div>
              <Field label="Jurusan">
                {(p) => (
                  <Select {...p} value={s.departmentId ?? ''} onChange={(e) => update(i, { departmentId: e.target.value })}>
                    <option value="">{usable.length ? 'Pilih jurusan' : 'Belum ada jurusan yang menaungi prodi'}</option>
                    {usable.map((d) => (
                      <option key={d.id} value={d.id}>{d.name} ({d.studyPrograms.length} prodi)</option>
                    ))}
                  </Select>
                )}
              </Field>
              {s.departmentId && (
                <p className="mt-1 text-caption text-steel">
                  Mencakup: {usable.find((d) => d.id === s.departmentId)?.studyPrograms.map((x) => `${x.level} ${x.name}`).join(', ')}
                </p>
              )}
            </div>
          ) : s.scopeLevel === 'prodi' ? (
            <Field label="Program studi">{(p) => <Select {...p} value={s.studyProgramId ?? ''} onChange={(e) => update(i, { studyProgramId: e.target.value })}><option value="">Pilih prodi</option>{programs.data?.filter((x) => x.isActive).map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}</option>)}</Select>}</Field>
          ) : (
            <p className="pb-2.5 text-body-sm text-steel">Semua data, termasuk verifikasi perusahaan dan kuesioner.</p>
          )}
          <IconButton icon="trash" label={value.length === 1 ? 'Minimal satu cakupan' : 'Hapus cakupan ini'} tone="danger" disabled={value.length === 1} onClick={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div><Button variant="secondary" onClick={() => onChange([...value, { scopeLevel: 'jurusan' }])}>Tambah cakupan</Button></div>
    </fieldset>
  );
}

const scopesValid = (scopes: ScopeInput[]) =>
  scopes.every((s) => s.scopeLevel === 'universitas' || (s.scopeLevel === 'jurusan' ? !!s.departmentId : !!s.studyProgramId));

const scopeLabel = (s: AdminRow['adminScopes'][number]) =>
  s.scopeLevel === 'universitas'
    ? 'Universitas'
    : s.scopeLevel === 'jurusan'
      ? `Jurusan ${s.department?.name ?? '?'} (${s.department?.studyPrograms.map((p) => `${p.level} ${p.name}`).join(', ') || 'belum ada prodi'})`
      : `Prodi ${s.studyProgram?.level} ${s.studyProgram?.name}`;

export function AdminsPage() {
  const queryClient = useQueryClient();
  const admins = useQuery({ queryKey: ['admins'], queryFn: () => get<AdminRow[]>('/super-admin/admins') });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admins'] });
  // activation: 'email' = kirim tautan aktivasi; 'manual' = super admin memverifikasi dan langsung mengaktifkan akun.
  const emptyForm = { name: '', email: '', scopes: [{ scopeLevel: 'jurusan' } as ScopeInput], activation: 'email' as 'email' | 'manual', password: '' };
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ admin: AdminRow; scopes: ScopeInput[] } | null>(null);
  const [passwordFor, setPasswordFor] = useState<AdminRow | null>(null);
  const [deleting, setDeleting] = useState<AdminRow | null>(null);
  const me = useAuth().user;
  const [q, setQ] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      post('/super-admin/admins', {
        name: form.name,
        email: form.email,
        scopes: form.scopes,
        ...(form.activation === 'manual' ? { password: form.password } : {}),
      }),
    onSuccess: () => {
      setDone(
        form.activation === 'manual'
          ? `Akun ${form.email} langsung aktif (verifikasi manual). Sandi sementara: ${form.password} — sampaikan lewat kanal resmi; sandi ini hanya tampil sekarang dan wajib diganti saat pertama masuk.`
          : `Undangan aktivasi dikirim ke ${form.email}.`,
      );
      setForm(emptyForm);
      setCreating(false);
      refresh();
    },
  });
  const manualReady = form.activation === 'email' || (form.password.length >= 8 && /[A-Za-z]/.test(form.password) && /\d/.test(form.password));
  const saveScopes = useMutation({
    mutationFn: () => put(`/super-admin/admins/${editing!.admin.id}/scopes`, { scopes: editing!.scopes }),
    onSuccess: () => { setDone(`Cakupan ${editing!.admin.name} diperbarui.`); setEditing(null); refresh(); },
  });
  const status = useMutation({ mutationFn: ({ id, suspended }: { id: string; suspended: boolean }) => post(`/super-admin/users/${id}/status`, { suspended }), onSuccess: refresh });
  const scopeText = (a: AdminRow) => (a.role === 'super_admin' ? 'Semua (super admin)' : a.adminScopes.map(scopeLabel).join('; ') || '—');
  const rows = (admins.data ?? []).filter((a) => !q.trim() || `${a.name} ${a.email}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <PageHeader
        eyebrow="Sistem"
        title="Admin & cakupan"
        actions={<Button onClick={() => { create.reset(); setDone(null); setCreating(true); }}>Tambah akun</Button>}
      >
        Admin tracer hanya melihat alumni dalam cakupannya. Verifikasi perusahaan, kuesioner, dan periode hanya untuk cakupan universitas. Suspend mencabut semua sesi aktif.
      </PageHeader>
      <div aria-live="polite">{done && <div className="mb-4"><Notice tone="success">{done}</Notice></div>}</div>
      <TableToolbar title="Daftar akun admin" count={admins.data?.length}>
        <label htmlFor="cari-admin" className="sr-only">Cari admin</label>
        <SearchInput id="cari-admin" placeholder="Cari nama atau email" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-72" />
      </TableToolbar>
      {admins.isPending ? <Loading what="admin" /> : admins.isError ? <ErrorState error={admins.error} /> : !rows.length ? (
        <EmptyState title={q ? `Tidak ada admin yang cocok dengan "${q}"` : 'Belum ada admin'} />
      ) : (
        <TableWrap>
          <table className="data-table min-w-[960px]">
            <thead><tr><th>Admin</th><th>Peran</th><th>Cakupan</th><th>Status</th><th>Terakhir masuk</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{a.name}</span>
                    <span className="block text-caption text-steel">{a.email}</span>
                  </th>
                  <td>{a.role === 'super_admin' ? 'Super admin' : 'Admin tracer'}</td>
                  <td className="max-w-[260px] text-charcoal">{scopeText(a)}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {a.status === 'pending_activation' ? <Badge tone="warn">Menunggu aktivasi</Badge> : a.status === 'suspended' ? <Badge tone="error">Disuspend</Badge> : <Badge tone="success">Aktif</Badge>}
                      {a.twoFactorConfigured && <Badge tone="info">2FA</Badge>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-steel">{a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Belum pernah'}</td>
                  <td className="text-right">
                    {a.id === me?.id ? (
                      <span className="text-caption text-steel" title="Ubah sandi akun Anda di menu Keamanan akun">Akun Anda</span>
                    ) : (
                      <div className="flex justify-end gap-0.5">
                        {a.role === 'admin_tracer' && (
                          <>
                            <IconButton
                              icon="sliders"
                              label="Ubah cakupan"
                              onClick={() => {
                                saveScopes.reset();
                                setDone(null);
                                setEditing({ admin: a, scopes: a.adminScopes.map((s) => ({ scopeLevel: s.scopeLevel, studyProgramId: s.studyProgramId ?? undefined, departmentId: s.departmentId ?? undefined })) });
                              }}
                            />
                            <IconButton
                              icon={a.status === 'suspended' ? 'unlock' : 'ban'}
                              label={a.status === 'suspended' ? 'Aktifkan akun' : 'Suspend akun'}
                              tone={a.status === 'suspended' ? 'neutral' : 'danger'}
                              busy={status.isPending && status.variables?.id === a.id}
                              onClick={() => status.mutate({ id: a.id, suspended: a.status !== 'suspended' })}
                            />
                          </>
                        )}
                        {a.status === 'pending_activation' ? (
                          <IconButton icon="check" label="Verifikasi manual & aktifkan" tone="primary" onClick={() => { setDone(null); setPasswordFor(a); }} />
                        ) : (
                          <IconButton icon="key" label="Ubah sandi" onClick={() => { setDone(null); setPasswordFor(a); }} />
                        )}
                        <IconButton icon="trash" label="Hapus akun" tone="danger" onClick={() => { setDone(null); setDeleting(a); }} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <Failure error={status.error} />

      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Tambah admin tracer"
        description="Untuk admin universitas, jurusan, atau program studi."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>Batal</Button>
            <Button busy={create.isPending} disabled={!form.name.trim() || !form.email.trim() || !scopesValid(form.scopes) || !manualReady} onClick={() => create.mutate()}>
              {form.activation === 'manual' ? 'Buat & aktifkan akun' : 'Buat & kirim undangan'}
            </Button>
          </>
        }
      >
        <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama lengkap" required>{(p) => <Input {...p} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
            <Field label="Email" required>{(p) => <Input {...p} type="email" autoComplete="off" placeholder="nama@poltektedc.ac.id" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
          </div>
          <ScopeEditor value={form.scopes} onChange={(scopes) => setForm({ ...form, scopes })} />
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-body-sm font-medium text-ink">Aktivasi akun</legend>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-hairline-soft p-3 has-[:checked]:border-brand-strong">
              <input type="radio" name="aktivasi" className="mt-1 h-4 w-4 accent-[rgb(var(--brand-strong))]" checked={form.activation === 'email'} onChange={() => setForm({ ...form, activation: 'email' })} />
              <span className="text-body-sm">
                <span className="block font-medium text-ink">Kirim tautan aktivasi ke email</span>
                <span className="block text-steel">Admin memverifikasi emailnya dan mengatur sandi sendiri.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-hairline-soft p-3 has-[:checked]:border-brand-strong">
              <input
                type="radio"
                name="aktivasi"
                className="mt-1 h-4 w-4 accent-[rgb(var(--brand-strong))]"
                checked={form.activation === 'manual'}
                onChange={() => setForm({ ...form, activation: 'manual', password: form.password || randomPassword() })}
              />
              <span className="text-body-sm">
                <span className="block font-medium text-ink">Verifikasi manual, aktifkan sekarang</span>
                <span className="block text-steel">Akun langsung aktif dengan sandi sementara dari Anda; tidak ada email aktivasi. Admin wajib mengganti sandi saat pertama masuk.</span>
              </span>
            </label>
            {form.activation === 'manual' && (
              <Field label="Sandi sementara" hint="Minimal 8 karakter, berisi huruf dan angka." required>
                {(p) => (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input {...p} className="flex-1 font-mono" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                    <Button type="button" variant="secondary" onClick={() => setForm({ ...form, password: randomPassword() })}>Buat acak</Button>
                  </div>
                )}
              </Field>
            )}
          </fieldset>
          <button type="submit" hidden />
        </form>
        <Failure error={create.error} />
      </Modal>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Cakupan ${editing.admin.name}` : 'Cakupan'}
        description="Perubahan berlaku pada permintaan berikutnya admin ini."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>Batal</Button>
            <Button busy={saveScopes.isPending} disabled={!editing || !scopesValid(editing.scopes)} onClick={() => saveScopes.mutate()}>Simpan cakupan</Button>
          </>
        }
      >
        {editing && <ScopeEditor value={editing.scopes.length ? editing.scopes : [{ scopeLevel: 'jurusan' }]} onChange={(scopes) => setEditing({ ...editing, scopes })} />}
        <Failure error={saveScopes.error} />
      </Modal>

      <AdminPasswordModal admin={passwordFor} onClose={() => setPasswordFor(null)} onDone={(msg) => { setDone(msg); setPasswordFor(null); refresh(); }} />
      <AdminDeleteModal admin={deleting} onClose={() => setDeleting(null)} onDone={(msg) => { setDone(msg); setDeleting(null); refresh(); }} />
    </>
  );
}

/** Sandi sementara acak (huruf + angka) untuk diserahkan ke pemilik akun. */
function randomPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (set: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('');
  return `${pick(letters, 6)}${pick(digits, 3)}${pick(letters, 1)}`;
}

/** Super admin menetapkan sandi baru; pemilik akun wajib menggantinya saat masuk berikutnya. */
function AdminPasswordModal({ admin, onClose, onDone }: { admin: AdminRow | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(true);
  const [openedFor, setOpenedFor] = useState<AdminRow | null>(null);
  if (admin && openedFor !== admin) {
    setOpenedFor(admin);
    setPassword(randomPassword());
    setVisible(true);
  }
  const save = useMutation({
    mutationFn: () => put<{ suspended: boolean }>(`/super-admin/admins/${admin!.id}/password`, { password }),
    onSuccess: (r) =>
      onDone(
        `${pending ? `Akun ${admin!.name} diverifikasi manual dan sudah aktif.` : `Sandi ${admin!.name} diperbarui.`} Sandi sementara: ${password}. Sampaikan lewat kanal resmi; ${admin!.email ?? 'pemilik akun'} wajib menggantinya saat masuk.${r.suspended ? ' Akun ini masih disuspend; aktifkan dulu agar bisa masuk.' : ''}`,
      ),
  });
  const close = () => {
    save.reset();
    onClose();
  };
  const valid = password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
  const pending = admin?.status === 'pending_activation';

  return (
    <Modal
      open={!!admin}
      onClose={close}
      title={pending ? `Verifikasi manual ${admin?.name ?? ''}` : `Ubah sandi ${admin?.name ?? ''}`}
      description={
        pending
          ? 'Akun langsung aktif dengan sandi sementara ini; tautan aktivasi yang sudah dikirim tidak berlaku lagi.'
          : 'Sandi lama langsung tidak berlaku dan semua sesi akun ini dikeluarkan.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button busy={save.isPending} disabled={!valid} onClick={() => save.mutate()}>{pending ? 'Aktifkan akun' : 'Simpan sandi'}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Sandi baru" hint="Minimal 8 karakter, berisi huruf dan angka. Pemilik akun wajib menggantinya saat masuk berikutnya." required>
          {(p) => (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input {...p} className="flex-1 font-mono" type={visible ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button type="button" variant="ghost" onClick={() => setVisible((v) => !v)}>{visible ? 'Sembunyikan' : 'Tampilkan'}</Button>
              <Button type="button" variant="secondary" onClick={() => setPassword(randomPassword())}>Buat acak</Button>
            </div>
          )}
        </Field>
        {admin?.role === 'super_admin' && (
          <Notice tone="info">Akun super admin tetap wajib memakai 2FA setelah sandi diganti.</Notice>
        )}
        <Failure error={save.error} />
      </div>
    </Modal>
  );
}

/** Hapus akun admin: tidak bisa masuk lagi, cakupan dihapus, email bisa dipakai akun baru. */
function AdminDeleteModal({ admin, onClose, onDone }: { admin: AdminRow | null; onClose: () => void; onDone: (msg: string) => void }) {
  const [confirm, setConfirm] = useState('');
  const remove = useMutation({
    mutationFn: () => del(`/super-admin/admins/${admin!.id}`),
    onSuccess: () => {
      setConfirm('');
      onDone(`Akun ${admin!.name} dihapus.`);
    },
  });
  const close = () => {
    setConfirm('');
    remove.reset();
    onClose();
  };
  // Ketik email untuk konfirmasi: mencegah salah klik pada tindakan yang tidak bisa dibatalkan dari layar ini.
  const matches = !!admin && confirm.trim().toLowerCase() === (admin.email ?? '').toLowerCase();

  return (
    <Modal
      open={!!admin}
      onClose={close}
      title={`Hapus akun ${admin?.name ?? ''}?`}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button variant="danger" busy={remove.isPending} disabled={!matches} onClick={() => remove.mutate()}>Hapus akun</Button>
        </>
      }
    >
      {admin && (
        <div className="flex flex-col gap-4">
          <p className="text-body-md text-charcoal">
            Akun <span className="font-medium text-ink">{admin.email}</span> ({admin.role === 'super_admin' ? 'super admin' : 'admin tracer'}) tidak bisa masuk lagi, semua sesinya dikeluarkan, dan cakupannya dihapus. Riwayat tindakannya tetap tercatat di log audit, dan email ini bisa dipakai untuk akun baru.
          </p>
          <p className="text-body-sm text-steel">Bila hanya ingin menonaktifkan sementara, gunakan Suspend.</p>
          <Field label="Ketik email akun untuk konfirmasi" required>
            {(p) => <Input {...p} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" placeholder={admin.email ?? ''} />}
          </Field>
          <Failure error={remove.error} />
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- pengaturan & template (A1)

const settingHelp: Record<string, string> = {
  'institution.name': 'Nama aplikasi di email/WA',
  'institution.pddikti_code': 'Kode perguruan tinggi PDDikti (kolom ekspor)',
  'institution.province': 'Provinsi kampus, cadangan UMP bila provinsi kerja kosong',
  'iku.waiting_months_max': 'Batas masa tunggu IKU 1 (bulan)',
  'iku.ump_multiplier': 'Pengali UMP untuk gaji layak',
  'iku.require_salary_threshold': 'Gaji layak wajib untuk IKU 1 (true/false)',
  'iku.cohort_offset_years': 'Selisih tahun angkatan target tracer',
  'auth.activation_ttl_days': 'Masa berlaku tautan aktivasi (hari)',
  'reminder.max_per_24h': 'Maks pengingat per alumni per channel per 24 jam',
  'talent.invites_per_day': 'Maks undangan talenta per perusahaan per hari',
};

export function SettingsPage() {
  const [tab, setTab] = useState<'settings' | 'templates'>('settings');
  return (
    <>
      <PageHeader eyebrow="Sistem" title="Pengaturan">
        Ambang IKU dan regulasi disimpan di sini, bukan di kode, karena Kepmen dan UMP berubah tiap tahun. Semua perubahan tercatat di log audit.
      </PageHeader>
      <Tabs value={tab} onChange={setTab} items={[['settings', 'Pengaturan'], ['templates', 'Template pesan']]} />
      {tab === 'settings' && <SettingsTab />}
      {tab === 'templates' && <TemplatesTab />}
    </>
  );
}

function SettingsTab() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['settings'], queryFn: () => get<{ key: string; value: unknown; updatedAt: string }[]>('/super-admin/settings') });
  const save = useMutation({ mutationFn: ({ key, value }: { key: string; value: unknown }) => put(`/super-admin/settings/${key}`, { value }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }) });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!list.data) return <Loading what="pengaturan" />;
  return (
    <>
      <TableWrap>
        <table className="data-table min-w-[760px]">
          <thead><tr><th>Pengaturan</th><th className="w-[38%]">Nilai (JSON)</th><th>Diubah</th><th className="text-right">Aksi</th></tr></thead>
          <tbody>
            {list.data.map((s) => {
              const raw = drafts[s.key] ?? JSON.stringify(s.value);
              let parsed: unknown;
              let valid = true;
              try { parsed = JSON.parse(raw); } catch { valid = false; }
              const id = `setting-${s.key.replace(/\W/g, '-')}`;
              return (
                <tr key={s.key}>
                  <th scope="row" className="font-normal">
                    <span className="block"><Mono>{s.key}</Mono></span>
                    <span className="mt-1 block text-caption text-steel">{settingHelp[s.key] ?? ''}</span>
                  </th>
                  <td>
                    <label htmlFor={id} className="sr-only">Nilai {s.key}</label>
                    <Input id={id} aria-invalid={!valid || undefined} aria-describedby={valid ? undefined : `${id}-err`} value={raw} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} className="font-mono" />
                    {!valid && <p id={`${id}-err`} className="mt-1 text-caption text-error">Format JSON tidak valid</p>}
                  </td>
                  <td className="whitespace-nowrap text-caption text-steel">{formatDateTime(s.updatedAt)}</td>
                  <td className="text-right">
                    <RowActions>
                      <IconButton
                        icon="check"
                        label={!valid ? 'Nilai belum valid' : raw === JSON.stringify(s.value) ? 'Belum ada perubahan' : 'Simpan pengaturan'}
                        tone="primary"
                        disabled={!valid || raw === JSON.stringify(s.value)}
                        busy={save.isPending && save.variables?.key === s.key}
                        onClick={() => save.mutate({ key: s.key, value: parsed })}
                      />
                    </RowActions>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <Failure error={save.error} />
    </>
  );
}

function TemplatesTab() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['templates'], queryFn: () => get<{ id: string; code: string; channel: 'email' | 'whatsapp'; subject: string | null; body: string; isActive: boolean }[]>('/super-admin/message-templates') });
  const [edit, setEdit] = useState<{ code: string; channel: string; subject: string; body: string; isActive: boolean } | null>(null);
  const save = useMutation({ mutationFn: () => put(`/super-admin/message-templates/${edit!.code}/${edit!.channel}`, { subject: edit!.subject || undefined, body: edit!.body, isActive: edit!.isActive }), onSuccess: () => { setEdit(null); queryClient.invalidateQueries({ queryKey: ['templates'] }); } });
  return (
    <>
      <p className="mb-4 text-body-sm text-steel">Placeholder: {'{{nama}} {{tautan}} {{kode}} {{periode}} {{batas}} {{judul}} {{isi}} {{pengirim}} {{aplikasi}}'}. Template nonaktif membuat pesan dilewati dan tercatat.</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {list.data?.map((t) => (
          <li key={t.id} className="flex flex-col rounded-xl border border-hairline bg-panel p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Mono>{t.code}</Mono>
              <Badge tone="info">{t.channel === 'email' ? 'Email' : 'WhatsApp'}</Badge>
              {!t.isActive && <Badge>Nonaktif</Badge>}
            </div>
            {t.subject && <p className="mt-2 text-body-sm font-medium text-ink">{t.subject}</p>}
            <p className="mt-1 line-clamp-3 flex-1 whitespace-pre-line text-body-sm text-steel">{t.body}</p>
            <RowActions className="mt-3"><IconButton icon="pencil" label="Ubah template" onClick={() => { save.reset(); setEdit({ code: t.code, channel: t.channel, subject: t.subject ?? '', body: t.body, isActive: t.isActive }); }} /></RowActions>
          </li>
        ))}
      </ul>
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit ? `Template ${edit.code} · ${edit.channel === 'email' ? 'Email' : 'WhatsApp'}` : 'Template'}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEdit(null)}>Batal</Button>
            <Button busy={save.isPending} disabled={!edit?.body.trim()} onClick={() => save.mutate()}>Simpan template</Button>
          </>
        }
      >
        {edit && (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            {edit.channel === 'email' && <Field label="Subjek">{(p) => <Input {...p} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} />}</Field>}
            <Field label="Isi">{(p) => <Textarea {...p} rows={10} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />}</Field>
            <Checkbox label="Aktif" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />
          </form>
        )}
        <Failure error={save.error} />
      </Modal>
    </>
  );
}

// ---------------------------------------------------------------- pemetaan ekspor (A3, G2)

interface MappingRow {
  templateVersion: string;
  columnOrder: number;
  columnHeader: string;
  sourceType: 'alumni_field' | 'question_code' | 'iku_field' | 'constant' | 'formula';
  sourceKey: string | null;
  valueMap: Record<string, string> | null;
  isRequired: boolean;
  isActiveVersion: boolean;
}

const sourceLabel = { alumni_field: 'Data alumni', question_code: 'Jawaban (kode)', iku_field: 'Snapshot IKU', constant: 'Konstanta', formula: 'Formula' };
const sourceHints: Record<string, string> = {
  alumni_field: 'nim, name, email, phone, gender, entry_year, graduation_year, graduation_date, gpa, pddikti_code, study_program_name',
  question_code: 'kode pertanyaan, mis. f8',
  iku_field: 'current_activity, waiting_months, field_relevance, salary_range_code, meets_salary_threshold, counts_for_iku1',
  constant: 'nilai tetap',
  formula: 'kode_pt, tahun_lulus, nama_kapital, bekerja_layak',
};

export function ExportMappingsPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['mappings'], queryFn: () => get<MappingRow[]>('/super-admin/export-mappings') });
  const versions = [...new Set(list.data?.map((m) => m.templateVersion) ?? [])];
  const active = list.data?.find((m) => m.isActiveVersion)?.templateVersion;
  const [version, setVersion] = useState<string | null>(null);
  const shown = version ?? active ?? versions[0] ?? '';
  const [draft, setDraft] = useState<{ version: string; cols: Omit<MappingRow, 'templateVersion' | 'columnOrder' | 'isActiveVersion'>[] } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['mappings'] });
  const save = useMutation({ mutationFn: () => put(`/super-admin/export-mappings/${draft!.version}`, { columns: draft!.cols }), onSuccess: () => { setVersion(draft!.version); setDraft(null); refresh(); } });
  const activate = useMutation({ mutationFn: (v: string) => post(`/super-admin/export-mappings/${v}/activate`), onSuccess: refresh });
  const rows = list.data?.filter((m) => m.templateVersion === shown).sort((a, b) => a.columnOrder - b.columnOrder) ?? [];

  const startEdit = (copyAs?: string) => setDraft({ version: copyAs ?? shown, cols: rows.map(({ columnHeader, sourceType, sourceKey, valueMap, isRequired }) => ({ columnHeader, sourceType, sourceKey, valueMap, isRequired })) });
  const upd = (i: number, patch: Partial<MappingRow>) => setDraft((d) => d && { ...d, cols: d.cols.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  return (
    <>
      <PageHeader eyebrow="Sistem" title="Pemetaan ekspor Kemdiktisaintek">
        Salin urutan dan header kolom persis dari template impor massal tracerstudy.kemdiktisaintek.go.id. Template resmi bisa berubah tiap periode; buat versi baru lalu aktifkan tanpa deploy ulang.
      </PageHeader>
      {list.isPending ? <Loading what="pemetaan" /> : list.isError ? <ErrorState error={list.error} /> : draft ? (
        <Card>
          <Field label="Nama versi" hint="Huruf, angka, titik, strip. Mis. 2026.1">{(p) => <Input {...p} value={draft.version} onChange={(e) => setDraft({ ...draft, version: e.target.value })} />}</Field>
          <ol className="mt-4 flex flex-col gap-3">
            {draft.cols.map((c, i) => (
              <li key={i} className="grid gap-2 rounded-md border border-hairline p-3 lg:grid-cols-[40px_1fr_170px_1fr_1fr_auto] lg:items-end">
                <span className="pb-3 text-body-sm text-steel">{i + 1}</span>
                <Field label="Header kolom">{(p) => <Input {...p} value={c.columnHeader} onChange={(e) => upd(i, { columnHeader: e.target.value })} />}</Field>
                <Field label="Sumber">{(p) => <Select {...p} value={c.sourceType} onChange={(e) => upd(i, { sourceType: e.target.value as MappingRow['sourceType'] })}>{Object.entries(sourceLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
                <Field label="Kunci sumber" hint={sourceHints[c.sourceType]}>{(p) => <Input {...p} value={c.sourceKey ?? ''} onChange={(e) => upd(i, { sourceKey: e.target.value || null })} />}</Field>
                <Field label="Konversi nilai" hint='JSON, mis. {"bekerja":"1"}'>{(p) => <Input {...p} defaultValue={c.valueMap ? JSON.stringify(c.valueMap) : ''} onBlur={(e) => { try { upd(i, { valueMap: e.target.value ? JSON.parse(e.target.value) : null }); } catch { /* biarkan; divalidasi saat simpan */ } }} />}</Field>
                <div className="flex flex-col gap-2">
                  <Checkbox label="Wajib" checked={c.isRequired} onChange={(e) => upd(i, { isRequired: e.target.checked })} />
                  <RowActions className="justify-start">
                    <IconButton icon="arrowUp" label="Naikkan kolom" disabled={i === 0} onClick={() => setDraft((d) => { if (!d) return d; const cols = [...d.cols]; [cols[i - 1], cols[i]] = [cols[i], cols[i - 1]]; return { ...d, cols }; })} />
                    <IconButton icon="trash" label="Hapus kolom" tone="danger" onClick={() => setDraft((d) => d && { ...d, cols: d.cols.filter((_, j) => j !== i) })} />
                  </RowActions>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setDraft({ ...draft, cols: [...draft.cols, { columnHeader: '', sourceType: 'alumni_field', sourceKey: '', valueMap: null, isRequired: false }] })}>Tambah kolom</Button>
            <Button busy={save.isPending} disabled={!draft.version || draft.cols.some((c) => !c.columnHeader)} onClick={() => save.mutate()}>Simpan versi</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>Batal</Button>
          </div>
          <Failure error={save.error} />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            {versions.length > 0 && (
              <div className="sm:w-64">
                <Field label="Versi">{(p) => <Select {...p} value={shown} onChange={(e) => setVersion(e.target.value)}>{versions.map((v) => <option key={v} value={v}>{v}{v === active ? ' (aktif)' : ''}</option>)}</Select>}</Field>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {shown && shown !== active && <Button busy={activate.isPending} onClick={() => activate.mutate(shown)}>Aktifkan versi ini</Button>}
              {shown && <Button variant="secondary" onClick={() => startEdit()}>Ubah versi ini</Button>}
              <Button variant="secondary" onClick={() => startEdit(`${new Date().getFullYear()}.1`)}>Salin jadi versi baru</Button>
            </div>
          </div>
          <Failure error={activate.error} />
          {!rows.length ? <EmptyState title="Belum ada pemetaan" /> : (
            <div className="relative overflow-x-auto rounded-xl border border-hairline bg-panel">
              <table className="data-table min-w-[720px]">
                <thead><tr><th className="font-medium">#</th><th className="font-medium">Header</th><th className="font-medium">Sumber</th><th className="font-medium">Konversi</th><th className="font-medium">Wajib</th></tr></thead>
                <tbody>
                  {rows.map((m) => (
                    <tr key={m.columnOrder}>
                      <td className="tabular-nums">{m.columnOrder}</td>
                      <td><Mono>{m.columnHeader}</Mono></td>
                      <td>{sourceLabel[m.sourceType]} · <Mono>{m.sourceKey ?? ''}</Mono></td>
                      <td className="text-caption">{m.valueMap ? JSON.stringify(m.valueMap) : '—'}</td>
                      <td>{m.isRequired ? 'Ya' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- log audit

export function AuditPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['audit', action, page],
    queryFn: () => get<{ items: { id: string; action: string; subjectType: string | null; subjectId: string | null; oldValues: unknown; newValues: unknown; ipAddress: string | null; createdAt: string; user: { name: string; role: string } | null }[]; total: number; pageSize: number }>(`/super-admin/audit-logs?page=${page}${action ? `&action=${encodeURIComponent(action)}` : ''}`),
    placeholderData: keepPreviousData,
  });
  const pages = logs.data ? Math.max(1, Math.ceil(logs.data.total / logs.data.pageSize)) : 1;
  return (
    <>
      <PageHeader eyebrow="Sistem" title="Log audit">Aksi admin: masuk, impor, akun, pengingat, verifikasi perusahaan, buka ulang respons, ekspor, pengaturan, jurusan, dan cakupan.</PageHeader>
      <div className="mb-4 flex flex-col gap-2 rounded-xl border border-hairline bg-panel p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="sm:w-80">
          <label htmlFor="audit-aksi" className="sr-only">Filter aksi</label>
          <SearchInput id="audit-aksi" placeholder="Filter awalan aksi, mis. company, export" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        </div>
        {logs.data && <p className="text-body-sm text-steel"><span className="font-semibold text-ink">{logs.data.total}</span> entri</p>}
      </div>
      {logs.isPending ? <Loading what="log" /> : logs.isError ? <ErrorState error={logs.error} /> : !logs.data.items.length ? (
        <EmptyState title={action ? `Tidak ada aksi berawalan "${action}"` : 'Belum ada log audit'} />
      ) : (
        <>
          <TableWrap className={logs.isFetching ? 'opacity-70 transition-opacity' : undefined}>
            <table className="data-table min-w-[900px]">
              <thead><tr><th>Waktu</th><th>Aksi</th><th>Pengguna</th><th>Objek</th><th>IP</th><th>Rincian</th></tr></thead>
              <tbody>
                {logs.data.items.map((l) => (
                  <tr key={l.id} className="align-top">
                    <td className="whitespace-nowrap text-steel">{formatDateTime(l.createdAt)}</td>
                    <td><Mono>{l.action}</Mono></td>
                    <td className="text-ink">{l.user?.name ?? 'Sistem'}</td>
                    <td className="text-steel">{l.subjectType ? `${l.subjectType} #${l.subjectId}` : '—'}</td>
                    <td className="text-steel"><span className="font-mono text-caption">{l.ipAddress ?? '—'}</span></td>
                    <td className="min-w-[200px]">
                      {l.oldValues != null || l.newValues != null ? (
                        <details>
                          <summary className="inline-flex min-h-8 cursor-pointer items-center text-caption font-medium text-brand-strong">Lihat perubahan</summary>
                          <pre className="mt-1 max-w-[420px] overflow-x-auto rounded-md bg-surface p-2 font-mono text-[12px] text-charcoal">{JSON.stringify({ sebelum: l.oldValues, sesudah: l.newValues }, null, 2)}</pre>
                        </details>
                      ) : (
                        <span className="text-caption text-steel">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <div className="mt-4 flex items-center justify-between text-body-sm text-steel">
            <span>Halaman {page} dari {pages}</span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
              <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya</Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
