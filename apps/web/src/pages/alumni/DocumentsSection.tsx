import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useRef, useState } from 'react';
import { Badge, Button, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, Select } from '../../components/ui';
import { del, get, openSigned, post, upload } from '../../lib/api';
import { formatDate } from '../../lib/format';

interface Doc {
  id: string;
  type: 'cv' | 'portfolio' | 'transcript' | 'other';
  title: string;
  sizeBytes: number;
  isPrimary: boolean;
  createdAt: string;
}

interface Certification {
  id: string;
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
  const docs = useQuery({ queryKey: ['documents'], queryFn: () => get<Doc[]>('/alumni/documents') });
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ type: 'cv', title: '', isPrimary: false });
  const [error, setError] = useState<string | null>(null);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['documents'] });
    queryClient.invalidateQueries({ queryKey: ['profile'] });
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
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" onClick={() => open(d.id)}>
                  Lihat
                </Button>
                {d.type === 'cv' && !d.isPrimary && (
                  <Button variant="ghost" busy={primary.isPending && primary.variables === d.id} onClick={() => primary.mutate(d.id)}>
                    Jadikan utama
                  </Button>
                )}
                <Button variant="ghost" busy={remove.isPending && remove.variables === d.id} onClick={() => remove.mutate(d.id)}>
                  Hapus
                </Button>
              </div>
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

function CertificationsSection() {
  const queryClient = useQueryClient();
  const certs = useQuery({ queryKey: ['certifications'], queryFn: () => get<Certification[]>('/alumni/certifications') });
  const [form, setForm] = useState({ name: '', issuer: '', issuedAt: '', expiresAt: '', credentialUrl: '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = useMutation({
    mutationFn: () => post('/alumni/certifications', Object.fromEntries(Object.entries(form).filter(([, v]) => v))),
    onSuccess: () => {
      setForm({ name: '', issuer: '', issuedAt: '', expiresAt: '', credentialUrl: '' });
      queryClient.invalidateQueries({ queryKey: ['certifications'] });
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/alumni/certifications/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['certifications'] }) });
  const now = new Date();

  return (
    <div className="mt-10">
      <h2 className="text-h5">Sertifikasi</h2>
      {certs.data && certs.data.length > 0 && (
        <ul className="mt-4 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
          {certs.data.map((c) => {
            const expired = c.expiresAt && new Date(c.expiresAt) < now;
            return (
              <li key={c.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-body-md font-medium text-ink">
                    {c.name} {expired && <Badge tone="warn">Kedaluwarsa</Badge>}
                  </p>
                  <p className="text-body-sm text-steel">
                    {[c.issuer, c.issuedAt && `terbit ${formatDate(c.issuedAt)}`, c.expiresAt && `berlaku sampai ${formatDate(c.expiresAt)}`].filter(Boolean).join(' · ')}
                  </p>
                  {c.credentialUrl && (
                    <a href={c.credentialUrl} target="_blank" rel="noreferrer noopener" className="text-body-sm text-ink underline underline-offset-4">
                      Bukti kredensial
                    </a>
                  )}
                </div>
                <Button variant="ghost" onClick={() => remove.mutate(c.id)}>
                  Hapus
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Field label="Nama sertifikasi" required>{(p) => <Input {...p} value={form.name} onChange={set('name')} />}</Field>
        <Field label="Penerbit">{(p) => <Input {...p} value={form.issuer} onChange={set('issuer')} />}</Field>
        <Field label="Tanggal terbit">{(p) => <Input {...p} type="date" value={form.issuedAt} onChange={set('issuedAt')} />}</Field>
        <Field label="Berlaku sampai" hint="Kosongkan bila tidak kedaluwarsa.">{(p) => <Input {...p} type="date" value={form.expiresAt} onChange={set('expiresAt')} />}</Field>
        <div className="sm:col-span-2">
          <Field label="Tautan bukti kredensial">{(p) => <Input {...p} type="url" value={form.credentialUrl} onChange={set('credentialUrl')} placeholder="https://" />}</Field>
        </div>
        {add.error && <div className="sm:col-span-2"><Notice tone="error">{(add.error as Error).message}</Notice></div>}
        <div className="sm:col-span-2">
          <Button type="submit" variant="secondary" busy={add.isPending} disabled={form.name.trim().length < 2}>
            Tambah sertifikasi
          </Button>
        </div>
      </form>
    </div>
  );
}
