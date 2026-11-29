import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconButton, RowActions } from '../../components/IconButton';
import { Badge, Button, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Modal, Mono, Notice, PageHeader, SearchInput, Select } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { StudyProgramRef } from '../../lib/types';

interface AlumniRow {
  id: string;
  nim: string;
  name: string;
  email: string | null;
  phone: string | null;
  graduationYear: number;
  contactMissing: boolean;
  studyProgram: { name: string; level: string };
  user: {
    status: 'pending_activation' | 'active' | 'suspended';
    lastLoginAt: string | null;
    outboundMessages: { status: string; channel: string; errorMessage: string | null; createdAt: string }[];
  } | null;
}

interface FailedDelivery {
  id: string;
  channel: string;
  purpose: string;
  recipient: string;
  errorMessage: string | null;
  createdAt: string;
  user: { name: string; alumni: { id: string; nim: string } | null } | null;
}

/** Sandi sementara: 10 karakter, selalu ada huruf dan angka, tanpa karakter yang mudah tertukar (0/O, 1/l/I). */
function generatePassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const pick = (set: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]);
  const chars = [...pick(letters, 1), ...pick(digits, 1), ...pick(all, 8)];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

const accountBadge = (a: AlumniRow) =>
  !a.user ? <Badge>Belum dibuat</Badge> : a.user.status === 'active' ? <Badge tone="success">Aktif</Badge> : a.user.status === 'suspended' ? <Badge tone="error">Disuspend</Badge> : <Badge tone="warn">Menunggu aktivasi</Badge>;

export function AlumniPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q');
  const [filters, setFilters] = useState({ q: urlQuery ?? '', studyProgramId: '', graduationYear: '', account: '', contactMissing: false, page: 1 });
  // Pencarian topbar membuka halaman ini dengan ?q=; sinkronkan juga saat halaman sudah terbuka.
  useEffect(() => {
    if (urlQuery !== null) setFilters((f) => ({ ...f, q: urlQuery, page: 1 }));
  }, [urlQuery]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [channels, setChannels] = useState<('email' | 'whatsapp')[]>(['email', 'whatsapp']);
  // Prodi sesuai cakupan admin (admin jurusan hanya melihat prodi di jurusannya; super admin semua).
  const programs = useQuery({ queryKey: ['career-programs'], queryFn: () => get<StudyProgramRef[]>('/admin/career/programs') });
  const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v !== false).map(([k, v]) => [k, String(v)]));
  const list = useQuery({ queryKey: ['admin-alumni', params.toString()], queryFn: () => get<{ items: AlumniRow[]; total: number; page: number; pageSize: number }>(`/admin/alumni?${params}`), placeholderData: keepPreviousData });
  const failed = useQuery({ queryKey: ['failed-deliveries'], queryFn: () => get<FailedDelivery[]>('/admin/deliveries/failed') });

  const action = useMutation({
    mutationFn: (kind: 'generate' | 'resend') => post<{ created?: number; resent?: number; sent?: number; skipped: number }>(`/admin/accounts/${kind}`, { alumniIds: [...selected], channels }),
    onSuccess: () => {
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ['admin-alumni'] });
      queryClient.invalidateQueries({ queryKey: ['failed-deliveries'] });
    },
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activating, setActivating] = useState<AlumniRow | null>(null);
  const remove = useMutation({
    mutationFn: () => post<{ deleted: number; skipped: number }>('/admin/alumni/delete', { alumniIds: [...selected] }),
    onSuccess: () => {
      setSelected(new Set());
      setConfirmDelete(false);
      queryClient.invalidateQueries({ queryKey: ['admin-alumni'] });
    },
  });
  const setF = (k: keyof typeof filters) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [k]: e.target.value, page: 1 }));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const rows = list.data?.items ?? [];
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  return (
    <>
      <PageHeader eyebrow="Alumni" title="Data & akun alumni">
        Akun dibuat dari data alumni. Tautan aktivasi dikirim ke email dan/atau WhatsApp. Menekan "Buat akun & kirim" lagi tidak membuat akun ganda; alumni yang belum aktivasi mendapat tautan baru.
      </PageHeader>

      <div className="mb-4 grid gap-3 rounded-xl border border-hairline bg-panel p-3 md:grid-cols-[minmax(0,1fr)_200px_140px_200px]">
        <label className="sr-only" htmlFor="alumni-q">Cari NIM atau nama</label>
        <SearchInput id="alumni-q" placeholder="Cari NIM atau nama" value={filters.q} onChange={setF('q')} />
        <label className="sr-only" htmlFor="alumni-prodi">Program studi</label>
        <Select id="alumni-prodi" value={filters.studyProgramId} onChange={setF('studyProgramId')}>
          <option value="">Semua prodi</option>
          {programs.data?.map((p) => <option key={p.id} value={p.id}>{p.level} {p.name}</option>)}
        </Select>
        <label className="sr-only" htmlFor="alumni-year">Tahun lulus</label>
        <Input id="alumni-year" type="number" inputMode="numeric" placeholder="Tahun lulus" value={filters.graduationYear} onChange={setF('graduationYear')} />
        <label className="sr-only" htmlFor="alumni-account">Status akun</label>
        <Select id="alumni-account" value={filters.account} onChange={setF('account')}>
          <option value="">Semua status akun</option>
          <option value="none">Belum dibuat</option>
          <option value="pending">Menunggu aktivasi</option>
          <option value="active">Aktif</option>
        </Select>
        <div className="px-1 md:col-span-4">
          <Checkbox label="Hanya yang tanpa email dan nomor HP" checked={filters.contactMissing} onChange={(e) => setFilters((f) => ({ ...f, contactMissing: e.target.checked, page: 1 }))} />
        </div>
      </div>

      <div className="sticky top-16 z-10 mb-4 flex flex-col gap-3 border-b border-hairline-soft bg-page/95 py-3 backdrop-blur lg:flex-row lg:items-center lg:justify-between">
        <p className="text-body-sm text-charcoal">{selected.size ? `${selected.size} alumni dipilih` : 'Pilih alumni untuk membuat akun atau mengirim ulang tautan.'}</p>
        <div className="flex flex-wrap items-center gap-3">
          <fieldset className="flex gap-4">
            <legend className="sr-only">Kirim lewat</legend>
            {(['email', 'whatsapp'] as const).map((c) => (
              <Checkbox key={c} label={c === 'email' ? 'Email' : 'WhatsApp'} checked={channels.includes(c)} onChange={(e) => setChannels((cs) => (e.target.checked ? [...cs, c] : cs.filter((x) => x !== c)))} />
            ))}
          </fieldset>
          <Button busy={action.isPending && action.variables === 'generate'} disabled={!selected.size || !channels.length} onClick={() => action.mutate('generate')}>Buat akun & kirim</Button>
          <Button variant="secondary" busy={action.isPending && action.variables === 'resend'} disabled={!selected.size || !channels.length} onClick={() => action.mutate('resend')}>Kirim ulang tautan</Button>
          <Button variant="danger" disabled={!selected.size} onClick={() => { remove.reset(); setConfirmDelete(true); }}>Hapus</Button>
        </div>
      </div>
      {action.data && (
        <div className="mb-4">
          <Notice tone={(action.data.created ?? 0) + (action.data.resent ?? 0) + (action.data.sent ?? 0) > 0 ? 'success' : 'warn'}>
            {action.variables === 'generate'
              ? `${action.data.created ?? 0} akun dibuat, ${action.data.resent ?? 0} tautan aktivasi dikirim ulang ke akun yang belum aktif`
              : `${action.data.sent ?? 0} tautan dikirim ulang`}
            {action.data.skipped ? `, ${action.data.skipped} dilewati (akun sudah aktif atau di luar cakupan).` : '.'} Status pengiriman tampil di kolom "Pengiriman terakhir".
          </Notice>
        </div>
      )}
      {action.error && <div className="mb-4"><Notice tone="error">{(action.error as Error).message}</Notice></div>}
      {remove.data && <div className="mb-4"><Notice tone="success">{remove.data.deleted} alumni dihapus{remove.data.skipped ? `, ${remove.data.skipped} dilewati (di luar cakupan)` : ''}. Impor ulang NIM yang sama akan memulihkannya.</Notice></div>}

      {list.isPending ? (
        <Loading what="alumni" />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : !rows.length ? (
        <EmptyState title="Tidak ada alumni yang cocok">Ubah filter, atau impor data alumni dari menu Impor data.</EmptyState>
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-xl border border-hairline bg-panel">
            <table className="data-table min-w-[860px]">
              <thead>
                <tr>
                  <th scope="col" className="w-12">
                    <input type="checkbox" aria-label="Pilih semua di halaman ini" className="h-5 w-5" checked={allOnPage} onChange={() => setSelected((s) => { const n = new Set(s); rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id))); return n; })} />
                  </th>
                  <th scope="col" className="font-medium">Alumni</th>
                  <th scope="col" className="font-medium">Prodi</th>
                  <th scope="col" className="font-medium">Kontak</th>
                  <th scope="col" className="font-medium">Akun</th>
                  <th scope="col" className="font-medium">Pengiriman terakhir</th>
                  <th scope="col" className="text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const last = a.user?.outboundMessages[0];
                  return (
                    <tr key={a.id} className={selected.has(a.id) ? 'bg-surface' : undefined}>
                      <td><input type="checkbox" aria-label={`Pilih ${a.name}`} className="h-5 w-5" checked={selected.has(a.id)} onChange={() => toggle(a.id)} /></td>
                      <td><span className="font-medium text-ink">{a.name}</span><span className="block"><Mono>{a.nim}</Mono></span></td>
                      <td>{a.studyProgram.level} {a.studyProgram.name}<span className="block text-caption text-steel">lulus {a.graduationYear}</span></td>
                      <td>{a.contactMissing ? <Badge tone="error">Tanpa kontak</Badge> : <>{a.email}<span className="block text-caption text-steel">{a.phone}</span></>}</td>
                      <td>{accountBadge(a)}</td>
                      <td>{last ? <><span className={last.status === 'failed' ? 'text-error' : 'text-charcoal'}>{last.channel} · {last.status}</span><span className="block text-caption text-steel">{formatDateTime(last.createdAt)}</span></> : '—'}</td>
                      <td className="text-right">
                        {a.user?.status !== 'suspended' && (
                          <RowActions>
                            <IconButton icon="key" label={a.user?.status === 'active' ? 'Atur sandi' : 'Aktivasi manual'} onClick={() => setActivating(a)} />
                          </RowActions>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex items-center justify-between text-body-sm text-steel">
            <span>{list.data.total} alumni</span>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Sebelumnya</Button>
              <Button variant="ghost" disabled={filters.page * list.data.pageSize >= list.data.total} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Berikutnya</Button>
            </div>
          </div>
        </>
      )}

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Hapus ${selected.size} alumni?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Batal</Button>
            <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>Ya, hapus</Button>
          </>
        }
      >
        <p className="text-body-md text-charcoal">Alumni hilang dari daftar, statistik, dan ekspor. Akun loginnya dinonaktifkan dan sesi yang sedang berjalan diputus.</p>
        <ul className="mt-3 max-h-40 overflow-y-auto rounded-lg border border-hairline-soft bg-surface-soft p-3 text-body-sm text-ink">
          {rows.filter((r) => selected.has(r.id)).map((r) => <li key={r.id}>{r.name} · <Mono>{r.nim}</Mono></li>)}
          {[...selected].some((id) => !rows.some((r) => r.id === id)) && <li className="text-steel">dan alumni terpilih di halaman lain</li>}
        </ul>
        <p className="mt-3 text-caption text-steel">Data tidak dihapus permanen: impor ulang NIM yang sama memulihkan alumni beserta akunnya (perlu aktivasi ulang).</p>
        {remove.error && <div className="mt-3"><Notice tone="error">{(remove.error as Error).message}</Notice></div>}
      </Modal>

      <ManualActivation alumni={activating} onClose={() => setActivating(null)} onDone={() => queryClient.invalidateQueries({ queryKey: ['admin-alumni'] })} />

      <section className="mt-12" aria-labelledby="failed-title">
        <h2 id="failed-title" className="text-h5">Gagal terkirim</h2>
        <p className="mt-1 text-body-sm text-steel">Pesan yang ditolak provider. Kirim ulang lewat channel lain, atau perbaiki kontak lewat impor ulang.</p>
        {failed.data && failed.data.length > 0 ? (
          <ul className="mt-4 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
            {failed.data.map((f) => (
              <li key={f.id} className="p-4 text-body-sm">
                <p className="text-ink">{f.user?.name ?? f.recipient} {f.user?.alumni && <Mono>{f.user.alumni.nim}</Mono>}</p>
                <p className="text-steel">{f.channel} ke {f.recipient} · {f.purpose} · {formatDateTime(f.createdAt)}</p>
                {f.errorMessage && <p className="text-error">{f.errorMessage}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-body-sm text-steel">Tidak ada pesan yang gagal terkirim.</p>
        )}
      </section>
    </>
  );
}

/** Aktivasi manual / atur sandi sementara saat tautan email atau WA tidak sampai. */
function ManualActivation({ alumni: a, onClose, onDone }: { alumni: AlumniRow | null; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(true);
  const [copied, setCopied] = useState(false);
  const save = useMutation({
    mutationFn: () => post<{ username: string }>(`/admin/alumni/${a!.id}/manual-activation`, { password }),
    onSuccess: onDone,
  });
  const close = () => {
    setPassword('');
    setCopied(false);
    save.reset();
    onClose();
  };
  const valid = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Username: ${save.data?.username ?? a?.nim}\nKata sandi sementara: ${password}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const isActive = a?.user?.status === 'active';
  return (
    <Modal
      open={!!a}
      onClose={close}
      title={a ? `${isActive ? 'Atur sandi' : 'Aktivasi manual'} · ${a.name}` : 'Aktivasi manual'}
      description={isActive ? 'Sandi lama tidak berlaku lagi dan sesi yang berjalan diputus.' : 'Akun langsung aktif tanpa menunggu tautan email atau WhatsApp.'}
      footer={
        save.isSuccess ? (
          <Button onClick={close}>Selesai</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>Batal</Button>
            <Button busy={save.isPending} disabled={!valid} onClick={() => save.mutate()}>{isActive ? 'Simpan sandi' : 'Aktifkan akun'}</Button>
          </>
        )
      }
    >
      {a && (save.isSuccess ? (
        <div className="flex flex-col gap-4">
          <Notice tone="success" title="Akun siap dipakai">Berikan data berikut langsung ke alumni (bukan lewat grup). Saat pertama masuk, alumni wajib mengganti sandi dan menyetujui pemrosesan data pribadi.</Notice>
          <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-y-2 rounded-lg border border-hairline bg-surface-soft p-4 text-body-sm">
            <dt className="text-steel">Username (NIM)</dt>
            <dd><Mono>{save.data.username}</Mono></dd>
            <dt className="text-steel">Sandi sementara</dt>
            <dd><Mono>{password}</Mono></dd>
            <dt className="text-steel">Alamat masuk</dt>
            <dd className="break-all text-ink">{window.location.origin}/masuk</dd>
          </dl>
          <div><Button variant="secondary" onClick={copy}>{copied ? 'Tersalin' : 'Salin username & sandi'}</Button></div>
        </div>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
          <p className="text-body-sm text-charcoal">Username untuk masuk: <Mono>{a.nim}</Mono></p>
          <Field label="Sandi sementara" hint="Minimal 8 karakter, berisi huruf dan angka. Alumni wajib menggantinya saat pertama masuk." required>
            {(p) => (
              <div className="flex gap-2">
                <Input {...p} type={show ? 'text' : 'password'} autoComplete="new-password" className="font-mono" value={password} onChange={(e) => setPassword(e.target.value)} />
                <Button type="button" variant="ghost" onClick={() => setShow((v) => !v)} aria-pressed={show}>{show ? 'Sembunyikan' : 'Tampilkan'}</Button>
              </div>
            )}
          </Field>
          <div><Button type="button" variant="secondary" onClick={() => { setPassword(generatePassword()); setShow(true); }}>Buat sandi acak</Button></div>
          {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
          <button type="submit" hidden />
        </form>
      ))}
    </Modal>
  );
}
