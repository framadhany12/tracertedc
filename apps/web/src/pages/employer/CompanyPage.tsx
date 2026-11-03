import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { CompanyBadge } from '../../components/status';
import { Button, ButtonLink, Card, ErrorState, Field, Input, Loading, Notice, PageHeader, Select, Textarea } from '../../components/ui';
import { ApiError, del, get, openSigned, post, put, upload } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, formatDateTime } from '../../lib/format';
import { companyStatusLabel } from '../../lib/labels';
import type { CompanyMine } from '../../lib/types';

const fields = ['name', 'industry', 'nib', 'npwp', 'address', 'city', 'province', 'website', 'description'] as const;
type FormState = Record<(typeof fields)[number], string>;

const fieldLabel: Record<string, string> = {
  name: 'Nama perusahaan',
  industry: 'Bidang industri',
  nib: 'NIB',
  address: 'Alamat',
  city: 'Kota',
  province: 'Provinsi',
  legal_document: 'dokumen NIB atau akta',
};

export function CompanyPage() {
  const { reload, user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['company'], queryFn: () => get<CompanyMine>('/employer/company') });
  const [form, setForm] = useState<FormState>(Object.fromEntries(fields.map((f) => [f, ''])) as FormState);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    const c = query.data.company;
    setForm(Object.fromEntries(fields.map((f) => [f, c[f] ?? ''])) as FormState);
  }, [query.data]);

  const save = useMutation({
    mutationFn: () => put<CompanyMine>('/employer/company', Object.fromEntries(fields.map((f) => [f, form[f] || undefined]))),
    onSuccess: (data) => {
      queryClient.setQueryData(['company'], data);
      setSaved(true);
    },
  });
  const submit = useMutation({
    mutationFn: () => post<CompanyMine>('/employer/company/submit'),
    onSuccess: async (data) => {
      queryClient.setQueryData(['company'], data);
      await reload();
    },
  });

  if (query.isPending) return <Loading what="profil perusahaan" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const { company, logs, missingForSubmit } = query.data;
  const editable = company.status !== 'suspended';
  const canSubmit = company.status === 'draft' || company.status === 'rejected';
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  const submitError = submit.error instanceof ApiError ? submit.error : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,720px)_300px]">
      <div className="min-w-0">
        <PageHeader eyebrow="Perusahaan" title={company.name} actions={<CompanyBadge status={company.status} />} />

        {user && !user.emailVerified && <EmailVerifyNotice />}
        <div className="mt-4">
          <StatusNotice mine={query.data} />
        </div>

        <form className="mt-6 flex flex-col gap-5" onSubmit={onSubmit}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nama perusahaan" required>
              {(p) => <Input {...p} value={form.name} onChange={set('name')} disabled={!editable} />}
            </Field>
            <Field label="Bidang industri" required>
              {(p) => <Input {...p} value={form.industry} onChange={set('industry')} disabled={!editable} placeholder="Contoh: Perbankan" />}
            </Field>
            <Field label="NIB" hint="13 digit" required>
              {(p) => <Input {...p} value={form.nib} onChange={set('nib')} inputMode="numeric" maxLength={13} disabled={!editable} />}
            </Field>
            <Field label="NPWP">
              {(p) => <Input {...p} value={form.npwp} onChange={set('npwp')} disabled={!editable} />}
            </Field>
          </div>
          <Field label="Alamat" required>
            {(p) => <Textarea {...p} value={form.address} onChange={set('address')} rows={2} disabled={!editable} />}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Kota" required>
              {(p) => <Input {...p} value={form.city} onChange={set('city')} disabled={!editable} />}
            </Field>
            <Field label="Provinsi" required>
              {(p) => <Input {...p} value={form.province} onChange={set('province')} disabled={!editable} />}
            </Field>
          </div>
          <Field label="Situs web">
            {(p) => <Input {...p} type="url" value={form.website} onChange={set('website')} placeholder="https://" disabled={!editable} />}
          </Field>
          <Field label="Tentang perusahaan" hint="Tampil di halaman lowongan untuk alumni.">
            {(p) => <Textarea {...p} value={form.description} onChange={set('description')} rows={4} disabled={!editable} />}
          </Field>
          {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
          {saved && <Notice tone="success">Profil perusahaan tersimpan.</Notice>}
          {editable && (
            <div>
              <Button type="submit" variant={canSubmit ? 'secondary' : 'primary'} busy={save.isPending}>
                Simpan profil
              </Button>
            </div>
          )}
        </form>
        <CompanyDocuments mine={query.data} />
      </div>

      <aside className="flex flex-col gap-6 lg:sticky lg:top-20 lg:self-start">
        {canSubmit && (
          <Card>
            <h2 className="text-h5">{company.status === 'rejected' ? 'Ajukan ulang verifikasi' : 'Ajukan verifikasi'}</h2>
            {missingForSubmit.length ? (
              <p className="mt-2 text-body-sm text-steel">
                Lengkapi dulu: {missingForSubmit.map((m) => fieldLabel[m] ?? m).join(', ')}. Simpan profil, lalu ajukan.
              </p>
            ) : (
              <p className="mt-2 text-body-sm text-steel">Admin kampus meninjau profil Anda. Anda mendapat notifikasi saat ada keputusan.</p>
            )}
            {submitError && (
              <div className="mt-3">
                <Notice tone="error">{submitError.message}</Notice>
              </div>
            )}
            <Button className="mt-4 w-full" busy={submit.isPending} disabled={missingForSubmit.length > 0} onClick={() => submit.mutate()}>
              Ajukan verifikasi
            </Button>
          </Card>
        )}
        {logs.length > 0 && (
          <div>
            <p className="eyebrow pb-2">Riwayat verifikasi</p>
            <ol className="flex flex-col gap-3 text-body-sm">
              {logs.map((l) => (
                <li key={l.id}>
                  <p className="text-ink">{companyStatusLabel[l.toStatus]}</p>
                  <p className="text-caption text-steel">{formatDateTime(l.createdAt)}</p>
                  {l.reason && <p className="text-charcoal">{l.reason}</p>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </aside>
    </div>
  );
}

function StatusNotice({ mine }: { mine: CompanyMine }) {
  const c = mine.company;
  if (c.status === 'approved')
    return (
      <Notice tone="success" title="Perusahaan terverifikasi" action={<ButtonLink to="/rekrutmen">Kelola lowongan</ButtonLink>}>
        Anda bisa memasang lowongan dan meninjau pelamar.
      </Notice>
    );
  if (c.status === 'pending')
    return <Notice tone="warn" title="Menunggu verifikasi admin kampus">Lowongan bisa dipasang setelah disetujui. Anda tetap bisa memperbarui profil.</Notice>;
  if (c.status === 'rejected')
    return (
      <Notice tone="error" title="Verifikasi ditolak">
        {c.rejectionReason ?? 'Admin tidak menyertakan alasan.'} Perbaiki data di bawah, simpan, lalu ajukan ulang.
      </Notice>
    );
  if (c.status === 'suspended')
    return <Notice tone="error" title="Perusahaan disuspend">Semua lowongan ditutup. Hubungi admin tracer kampus untuk peninjauan.</Notice>;
  return <Notice tone="info" title="Langkah berikutnya">Lengkapi profil perusahaan, simpan, lalu ajukan verifikasi.</Notice>;
}

function EmailVerifyNotice() {
  const resend = useMutation({ mutationFn: () => post<{ alreadyVerified: boolean }>('/auth/resend-verification') });
  return (
    <Notice
      tone="warn"
      title="Verifikasi email kantor Anda"
      action={
        <Button variant="secondary" busy={resend.isPending} disabled={resend.isSuccess} onClick={() => resend.mutate()}>
          {resend.isSuccess ? 'Tautan terkirim' : 'Kirim ulang tautan'}
        </Button>
      }
    >
      Buka tautan yang kami kirim ke email Anda. Pengajuan verifikasi perusahaan baru bisa dilakukan setelah email terverifikasi; akun yang tidak diverifikasi dalam 7 hari dihapus.
      {resend.error && <span className="mt-2 block text-error">{(resend.error as Error).message}</span>}
    </Notice>
  );
}

const docLabel: Record<string, string> = { nib: 'NIB', akta: 'Akta pendirian', npwp: 'NPWP', siup: 'SIUP', other: 'Lainnya' };

function CompanyDocuments({ mine }: { mine: CompanyMine }) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState('nib');
  const editable = mine.company.status === 'draft' || mine.company.status === 'rejected' || mine.company.status === 'approved';
  const removable = mine.company.status === 'draft' || mine.company.status === 'rejected';
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['company'] });
  const add = useMutation({
    mutationFn: () => {
      const file = fileRef.current?.files?.[0];
      if (!file) throw new Error('Pilih file PDF, JPG, atau PNG.');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('type', type);
      return upload('/employer/company/documents', fd);
    },
    onSuccess: () => {
      if (fileRef.current) fileRef.current.value = '';
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/employer/company/documents/${id}`), onSuccess: refresh });
  const failure = add.error ?? remove.error;

  return (
    <section className="mt-10" aria-labelledby="legal-title">
      <h2 id="legal-title" className="text-h5">Dokumen legalitas</h2>
      <p className="mt-1 text-body-sm text-steel">Wajib minimal NIB atau akta pendirian. PDF, JPG, atau PNG, maksimal 5 MB. Hanya admin kampus yang bisa membukanya.</p>
      {mine.documents.length > 0 && (
        <ul className="mt-4 divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
          {mine.documents.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 p-4">
              <div>
                <p className="text-body-md text-ink">{docLabel[d.type]}</p>
                <p className="text-caption text-steel">Diunggah {formatDate(d.createdAt)}</p>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" onClick={() => openSigned(`/employer/company/documents/${d.id}/url`)}>Lihat</Button>
                {removable && <Button variant="ghost" onClick={() => remove.mutate(d.id)}>Hapus</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <div className="sm:w-48">
            <Field label="Jenis">
              {(p) => (
                <Select {...p} value={type} onChange={(e) => setType(e.target.value)}>
                  {Object.entries(docLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              )}
            </Field>
          </div>
          <div className="flex-1">
            <Field label="File">
              {(p) => <input {...p} ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="file-input" />}
            </Field>
          </div>
          <Button type="submit" variant="secondary" busy={add.isPending}>Unggah</Button>
        </form>
      )}
      {failure && <div className="mt-3"><Notice tone="error">{(failure as Error).message}</Notice></div>}
    </section>
  );
}
