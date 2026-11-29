import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { Button, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, PageHeader } from '../../components/ui';
import { get, put } from '../../lib/api';
import type { Accreditation, ContactAudience, ContactPerson } from '../../lib/types';

type ContactRow = { name: string; position: string; phone: string; email: string; audience: ContactAudience[] };
const emptyRow = (): ContactRow => ({ name: '', position: '', phone: '', email: '', audience: ['alumni', 'employer'] });
const toRow = (c: ContactPerson): ContactRow => ({ name: c.name, position: c.position ?? '', phone: c.phone ?? '', email: c.email ?? '', audience: c.audience });

/** Super admin: kontak person kampus (laman alumni & perusahaan) dan tautan akreditasi (landing page & laman alumni). */
export function SiteInfoPage() {
  const query = useQuery({ queryKey: ['site-info-admin'], queryFn: () => get<{ contacts: ContactPerson[]; accreditation: Accreditation | null }>('/super-admin/site-info') });

  if (query.isPending) return <Loading what="pengaturan kontak" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  return (
    <div className="max-w-[880px]">
      <PageHeader eyebrow="Sistem" title="Kontak & akreditasi">
        Kontak person tampil di beranda alumni, profil perusahaan, dan halaman Kontak kampus. Tautan akreditasi menjadi menu di landing page dan laman alumni.
      </PageHeader>
      <ContactsEditor initial={query.data.contacts} />
      <AccreditationEditor initial={query.data.accreditation} />
    </div>
  );
}

function ContactsEditor({ initial }: { initial: ContactPerson[] }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<ContactRow[]>(() => (initial.length ? initial.map(toRow) : [emptyRow()]));
  // Pesan tersimpan hanya selama isian sama persis dengan yang baru disimpan.
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const saved = savedSnapshot === JSON.stringify(rows);

  const save = useMutation({
    mutationFn: () =>
      put<ContactPerson[]>('/super-admin/site-info/contacts', {
        // Baris yang sama sekali kosong diabaikan, supaya baris kosong bawaan tidak ikut tersimpan.
        contacts: rows.filter((r) => r.name.trim() || r.phone.trim() || r.email.trim()),
      }),
    onSuccess: (data) => {
      const next = data.length ? data.map(toRow) : [emptyRow()];
      setRows(next);
      setSavedSnapshot(JSON.stringify(next));
      queryClient.invalidateQueries({ queryKey: ['site-contacts'] });
      queryClient.invalidateQueries({ queryKey: ['site-info-admin'] });
    },
  });
  const update = (i: number, patch: Partial<ContactRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleAudience = (i: number, a: ContactAudience) =>
    update(i, { audience: rows[i]!.audience.includes(a) ? rows[i]!.audience.filter((x) => x !== a) : [...rows[i]!.audience, a] });
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const next = [...rs];
      [next[i], next[i + d]] = [next[i + d]!, next[i]!];
      return next;
    });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <section aria-labelledby="kontak-title">
      <h2 id="kontak-title" className="text-h5">Kontak person</h2>
      <p className="mt-1 text-body-sm text-steel">Urutan di sini sama dengan urutan tampil. Beranda alumni dan profil perusahaan menampilkan dua kontak teratas.</p>
      <form className="mt-4 flex flex-col gap-4" onSubmit={onSubmit}>
        {rows.map((r, i) => (
          <Card key={i} className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-body-sm font-medium text-ink">Kontak {i + 1}</p>
              <RowActions>
                <IconButton icon="arrowUp" label="Naikkan kontak" disabled={i === 0} onClick={() => move(i, -1)} />
                <IconButton icon="arrowDown" label="Turunkan kontak" disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
                <IconButton icon="trash" label="Hapus kontak" tone="danger" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [emptyRow()]))} />
              </RowActions>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama" required>{(p) => <Input {...p} value={r.name} onChange={(e) => update(i, { name: e.target.value })} />}</Field>
              <Field label="Jabatan / unit">{(p) => <Input {...p} value={r.position} onChange={(e) => update(i, { position: e.target.value })} placeholder="Contoh: Pusat Karier & Tracer Study" />}</Field>
              <Field label="Telepon / WhatsApp">{(p) => <Input {...p} type="tel" inputMode="tel" value={r.phone} onChange={(e) => update(i, { phone: e.target.value })} placeholder="62812xxxxxxx" />}</Field>
              <Field label="Email">{(p) => <Input {...p} type="email" value={r.email} onChange={(e) => update(i, { email: e.target.value })} />}</Field>
            </div>
            <fieldset>
              <legend className="text-body-sm font-medium text-ink">Tampilkan untuk</legend>
              <div className="mt-2 flex flex-wrap gap-6">
                <Checkbox label="Alumni" checked={r.audience.includes('alumni')} onChange={() => toggleAudience(i, 'alumni')} />
                <Checkbox label="Perusahaan" checked={r.audience.includes('employer')} onChange={() => toggleAudience(i, 'employer')} />
              </div>
            </fieldset>
          </Card>
        ))}
        <div>
          <Button type="button" variant="secondary" disabled={rows.length >= 12} onClick={() => setRows((rs) => [...rs, emptyRow()])}>Tambah kontak</Button>
        </div>
        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        {saved && <Notice tone="success">Kontak person tersimpan.</Notice>}
        <div>
          <Button type="submit" busy={save.isPending}>Simpan kontak</Button>
        </div>
      </form>
    </section>
  );
}

function AccreditationEditor({ initial }: { initial: Accreditation | null }) {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState(initial?.url ?? '');
  const [label, setLabel] = useState(initial?.label ?? '');
  const save = useMutation({
    mutationFn: () => put<Accreditation | null>('/super-admin/site-info/accreditation', { url: url.trim(), label: label.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['site-public'] });
      queryClient.invalidateQueries({ queryKey: ['site-info-admin'] });
    },
  });

  return (
    <section aria-labelledby="akreditasi-title" className="mt-12">
      <h2 id="akreditasi-title" className="text-h5">Akreditasi</h2>
      <p className="mt-1 text-body-sm text-steel">Menu ini membuka tautan di tab baru, mis. halaman sertifikat akreditasi BAN-PT/LAM. Kosongkan tautan untuk menyembunyikan menu.</p>
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <Field label="Tautan">{(p) => <Input {...p} type="url" value={url} onChange={(e) => { setUrl(e.target.value); save.reset(); }} placeholder="https://" />}</Field>
          <Field label="Nama menu" hint="Bawaan: Akreditasi">{(p) => <Input {...p} value={label} onChange={(e) => { setLabel(e.target.value); save.reset(); }} maxLength={60} placeholder="Akreditasi" />}</Field>
        </div>
        {url.trim() && /^https?:\/\//.test(url.trim()) && (
          <p className="text-body-sm">
            <a href={url.trim()} target="_blank" rel="noopener noreferrer" className="text-brand-strong underline underline-offset-4">Uji tautan</a>
          </p>
        )}
        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        {save.isSuccess && <Notice tone="success">{save.data ? 'Menu akreditasi tampil di landing page dan laman alumni.' : 'Menu akreditasi disembunyikan.'}</Notice>}
        <div>
          <Button type="submit" busy={save.isPending}>Simpan tautan</Button>
        </div>
      </form>
    </section>
  );
}
