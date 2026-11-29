import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useRef, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { Badge, Button, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, Select } from '../../components/ui';
import { del, get, openSigned, post, upload } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';

interface Doc {
  id: string;
  type: 'cv' | 'portfolio' | 'transcript' | 'other';
  title: string;
  sizeBytes: number;
  isPrimary: boolean;
  createdAt: string;
}

type Category = 'sertifikasi' | 'pelatihan' | 'seminar' | 'organisasi';

interface Certification {
  id: string;
  category: Category;
  role: string | null;
  name: string;
  issuer: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  credentialUrl: string | null;
}

const typeLabel: Record<Doc['type'], string> = { cv: 'CV', portfolio: 'Portofolio', transcript: 'Transkrip', other: 'Lainnya' };
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

export function DocumentsSection() {
  const queryClient = useQueryClient();
  const { reload } = useAuth();
  const docs = useQuery({ queryKey: ['documents'], queryFn: () => get<Doc[]>('/alumni/documents') });
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ type: 'cv', title: '', isPrimary: false });
  const [error, setError] = useState<string | null>(null);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['documents'] });
    queryClient.invalidateQueries({ queryKey: ['profile'] });
    // CV termasuk syarat profil lengkap: status menu terkunci ikut diperbarui.
    queryClient.invalidateQueries({ queryKey: ['alumni-access'] });
    void reload();
  };

  const add = useMutation({
    mutationFn: () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error('Pilih file PDF, JPG, atau PNG.');
      if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB.');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('type', form.type);
      fd.append('title', form.title.trim() || file.name.replace(/\.[^.]+$/, ''));
      fd.append('isPrimary', String(form.isPrimary));
      return upload('/alumni/documents', fd);
    },
    onSuccess: () => {
      setForm({ type: 'cv', title: '', isPrimary: false });
      if (fileRef.current) fileRef.current.value = '';
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/alumni/documents/${id}`), onSuccess: refresh });
  const primary = useMutation({ mutationFn: (id: string) => post(`/alumni/documents/${id}/primary`), onSuccess: refresh });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    add.mutate();
  }

  async function open(id: string) {
    setError(null);
    try {
      await openSigned(`/alumni/documents/${id}/url`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section aria-labelledby="docs-title" className="mt-10">
      <h2 id="docs-title" className="text-h5">
        CV & dokumen
      </h2>
      <p className="mt-1 text-body-sm text-steel">CV utama ikut terkirim saat Anda melamar. Dokumen yang sudah dipakai melamar tetap tersimpan untuk perusahaan walau Anda menggantinya.</p>

      {docs.isPending ? (
        <Loading what="dokumen" />
      ) : docs.isError ? (
        <ErrorState error={docs.error} retry={() => docs.refetch()} />
      ) : docs.data.length > 0 ? (
        <ul className="mt-4 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
          {docs.data.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-body-md font-medium text-ink">
                  {d.title} {d.isPrimary && <Badge tone="success">CV utama</Badge>}
                </p>
                <p className="text-body-sm text-steel">
                  {typeLabel[d.type]} · {kb(d.sizeBytes)} · {formatDate(d.createdAt)}
                </p>
              </div>
              <RowActions>
                <IconButton icon="eye" label="Lihat dokumen" onClick={() => open(d.id)} />
                {d.type === 'cv' && !d.isPrimary && (
                  <IconButton icon="star" label="Jadikan CV utama" busy={primary.isPending && primary.variables === d.id} onClick={() => primary.mutate(d.id)} />
                )}
                <IconButton icon="trash" label="Hapus dokumen" tone="danger" busy={remove.isPending && remove.variables === d.id} onClick={() => remove.mutate(d.id)} />
              </RowActions>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-body-sm text-steel">Belum ada dokumen.</p>
      )}
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}

      <Card className="mt-4">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
          <Field label="Jenis dokumen">
            {(p) => (
              <Select {...p} value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                {Object.entries(typeLabel).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Judul" hint="Kosongkan untuk memakai nama file.">
            {(p) => <Input {...p} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} maxLength={150} />}
          </Field>
          <div className="sm:col-span-2">
            <Field label="File" hint="PDF, JPG, atau PNG, maksimal 5 MB." required>
              {(p) => <input {...p} ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="file-input" />}
            </Field>
          </div>
          {form.type === 'cv' && (
            <div className="sm:col-span-2">
              <Checkbox label="Jadikan CV utama" checked={form.isPrimary} onChange={(e) => setForm((f) => ({ ...f, isPrimary: e.target.checked }))} />
            </div>
          )}
          {add.error && <div className="sm:col-span-2"><Notice tone="error">{(add.error as Error).message}</Notice></div>}
          <div className="sm:col-span-2">
            <Button type="submit" variant="secondary" busy={add.isPending}>
              Unggah dokumen
            </Button>
          </div>
        </form>
      </Card>

      <CertificationsSection />
    </section>
  );
}

/** Tautan Google Drive/Docs: sering tersimpan privat, jadi beri pengingat soal akses berbagi. */
const isGoogleLink = (url: string) => /(^|\/\/|\.)(drive|docs)\.google\.com\//i.test(url.trim());
const looksLikeUrl = (url: string) => /^https?:\/\/\S+\.\S+/.test(url.trim());

/** Label isian per jenis; kolom basis data dipakai bersama (lihat CertificationDto di API). */
const CATEGORY: Record<
  Category,
  { label: string; plural: string; name: string; issuer: string | null; start: string; end: string | null; endHint?: string; link: string; linkRequired: boolean; add: string }
> = {
  sertifikasi: {
    label: 'Sertifikasi',
    plural: 'Sertifikasi',
    name: 'Nama sertifikasi',
    issuer: 'Penerbit',
    start: 'Tanggal terbit',
    end: 'Berlaku sampai',
    endHint: 'Kosongkan bila tidak kedaluwarsa.',
    link: 'Tautan bukti sertifikasi',
    linkRequired: true,
    add: 'Tambah sertifikasi',
  },
  pelatihan: {
    label: 'Pelatihan',
    plural: 'Pelatihan',
    name: 'Nama pelatihan',
    issuer: 'Penyelenggara',
    start: 'Tanggal mulai',
    end: 'Tanggal selesai',
    link: 'Tautan sertifikat pelatihan',
    linkRequired: true,
    add: 'Tambah pelatihan',
  },
  seminar: {
    label: 'Seminar',
    plural: 'Seminar',
    name: 'Judul seminar',
    issuer: 'Penyelenggara',
    start: 'Tanggal',
    end: null,
    link: 'Tautan sertifikat / bukti keikutsertaan',
    linkRequired: true,
    add: 'Tambah seminar',
  },
  organisasi: {
    label: 'Organisasi',
    plural: 'Pengalaman organisasi',
    name: 'Nama organisasi',
    issuer: null,
    start: 'Mulai',
    end: 'Selesai',
    endHint: 'Kosongkan bila masih aktif.',
    link: 'Tautan bukti (opsional)',
    linkRequired: false,
    add: 'Tambah pengalaman organisasi',
  },
};
const ORDER: Category[] = ['sertifikasi', 'pelatihan', 'seminar', 'organisasi'];

const emptyForm = { name: '', issuer: '', role: '', issuedAt: '', expiresAt: '', credentialUrl: '' };

function describe(c: Certification) {
  const d = (v: string | null) => (v ? formatDate(v) : '');
  switch (c.category) {
    case 'sertifikasi':
      return [c.issuer, c.issuedAt && `terbit ${d(c.issuedAt)}`, c.expiresAt && `berlaku sampai ${d(c.expiresAt)}`];
    case 'organisasi':
      return [c.role, c.issuedAt && `${d(c.issuedAt)} – ${c.expiresAt ? d(c.expiresAt) : 'sekarang'}`];
    case 'seminar':
      return [c.issuer, c.issuedAt && d(c.issuedAt)];
    default:
      return [c.issuer, c.issuedAt && (c.expiresAt && c.expiresAt !== c.issuedAt ? `${d(c.issuedAt)} – ${d(c.expiresAt)}` : d(c.issuedAt))];
  }
}

/** Sertifikasi, pelatihan, seminar, dan pengalaman organisasi alumni; tampil juga ke perusahaan di pencarian talenta. */
function CertificationsSection() {
  const queryClient = useQueryClient();
  const certs = useQuery({ queryKey: ['certifications'], queryFn: () => get<Certification[]>('/alumni/certifications') });
  const [category, setCategory] = useState<Category>('sertifikasi');
  const [form, setForm] = useState(emptyForm);
  const meta = CATEGORY[category];
  const set = (k: keyof typeof emptyForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = useMutation({
    mutationFn: () => {
      // Hanya kirim isian yang relevan untuk jenis terpilih.
      const relevant = (k: string) => (k !== 'issuer' || !!meta.issuer) && (k !== 'role' || category === 'organisasi') && (k !== 'expiresAt' || !!meta.end);
      return post('/alumni/certifications', {
        category,
        ...Object.fromEntries(Object.entries(form).filter(([k, v]) => v.trim() && relevant(k))),
      });
    },
    onSuccess: () => {
      setForm(emptyForm);
      queryClient.invalidateQueries({ queryKey: ['certifications'] });
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/alumni/certifications/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['certifications'] }) });
  const now = new Date();
  const items = certs.data ?? [];
  const linkOk = meta.linkRequired ? looksLikeUrl(form.credentialUrl) : !form.credentialUrl.trim() || looksLikeUrl(form.credentialUrl);

  return (
    <div className="mt-10">
      <h2 className="text-h5">Sertifikasi & pengalaman</h2>
      <p className="mt-1 text-body-sm text-steel">Sertifikasi, pelatihan, seminar, dan pengalaman organisasi tampil di profil Anda saat perusahaan mencari talenta.</p>

      {ORDER.filter((cat) => items.some((c) => c.category === cat)).map((cat) => (
        <div key={cat} className="mt-5">
          <h3 className="eyebrow">{CATEGORY[cat].plural}</h3>
          <ul className="mt-2 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
            {items
              .filter((c) => c.category === cat)
              .map((c) => {
                const expired = c.category === 'sertifikasi' && c.expiresAt && new Date(c.expiresAt) < now;
                return (
                  <li key={c.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-body-md font-medium text-ink">
                        {c.name} {expired && <Badge tone="warn">Kedaluwarsa</Badge>}
                      </p>
                      <p className="text-body-sm text-steel">{describe(c).filter(Boolean).join(' · ')}</p>
                      {c.credentialUrl ? (
                        <a href={c.credentialUrl} target="_blank" rel="noreferrer noopener" className="text-body-sm text-ink underline underline-offset-4">
                          Lihat bukti
                        </a>
                      ) : (
                        CATEGORY[c.category].linkRequired && (
                          // Data lama sebelum tautan diwajibkan.
                          <p className="text-caption text-warn">Belum ada tautan bukti. Hapus lalu tambahkan ulang dengan tautannya.</p>
                        )
                      )}
                    </div>
                    <IconButton icon="trash" label="Hapus" tone="danger" busy={remove.isPending && remove.variables === c.id} onClick={() => remove.mutate(c.id)} />
                  </li>
                );
              })}
          </ul>
        </div>
      ))}

      <Card className="mt-6">
        <fieldset>
          <legend className="text-body-sm font-medium text-ink">Yang ingin ditambahkan</legend>
          <div role="radiogroup" aria-label="Jenis" className="mt-2 flex flex-wrap gap-2">
            {ORDER.map((cat) => (
              <button
                key={cat}
                type="button"
                role="radio"
                aria-checked={category === cat}
                onClick={() => {
                  setCategory(cat);
                  add.reset();
                }}
                className={`min-h-11 rounded-full border px-4 text-body-sm lg:min-h-9 ${category === cat ? 'border-primary bg-primary text-on-primary' : 'border-control text-ink hover:bg-surface'}`}
              >
                {CATEGORY[cat].label}
              </button>
            ))}
          </div>
        </fieldset>

        <form
          className="mt-5 grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (form.name.trim().length >= 2 && linkOk) add.mutate();
          }}
        >
          <Field label={meta.name} required>{(p) => <Input {...p} value={form.name} onChange={set('name')} />}</Field>
          {category === 'organisasi' ? (
            <Field label="Jabatan / peran">{(p) => <Input {...p} value={form.role} onChange={set('role')} placeholder="Contoh: Ketua Himpunan Mahasiswa" />}</Field>
          ) : (
            <Field label={meta.issuer ?? 'Penyelenggara'}>{(p) => <Input {...p} value={form.issuer} onChange={set('issuer')} />}</Field>
          )}
          <Field label={meta.start}>{(p) => <Input {...p} type="date" value={form.issuedAt} onChange={set('issuedAt')} />}</Field>
          {meta.end && <Field label={meta.end} hint={meta.endHint}>{(p) => <Input {...p} type="date" value={form.expiresAt} onChange={set('expiresAt')} />}</Field>}
          <div className="sm:col-span-2">
            <Field
              label={meta.link}
              hint={`${meta.linkRequired ? 'Tautan halaman kredensial dari penerbit, atau tautan berkas sertifikat.' : 'Mis. SK kepengurusan atau halaman organisasi.'} Jika diunggah di Google Drive, atur akses berbagi ke “Siapa saja yang memiliki link” agar perusahaan dapat membukanya.`}
              required={meta.linkRequired}
            >
              {(p) => <Input {...p} type="url" value={form.credentialUrl} onChange={set('credentialUrl')} placeholder="https://" />}
            </Field>
            {isGoogleLink(form.credentialUrl) && (
              <div className="mt-2">
                <Notice tone="warn" title="Pastikan berkas Google Drive dapat diakses">
                  Buka berkas di Google Drive → Bagikan → Akses umum → pilih “Siapa saja yang memiliki link” (Pelihat). Uji dengan membuka tautan di jendela penyamaran; jika diminta login atau izin akses, perusahaan juga tidak bisa melihatnya.
                </Notice>
              </div>
            )}
          </div>
          {add.error && <div className="sm:col-span-2"><Notice tone="error">{(add.error as Error).message}</Notice></div>}
          <div className="sm:col-span-2">
            <Button type="submit" variant="secondary" busy={add.isPending} disabled={form.name.trim().length < 2 || !linkOk}>
              {meta.add}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
