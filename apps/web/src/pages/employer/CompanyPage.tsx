import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CampusContacts } from '../../components/CampusContacts';
import { FormEvent, useEffect, useState } from 'react';
import { CompanyBadge } from '../../components/status';
import { Button, ButtonLink, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, PageHeader, Textarea } from '../../components/ui';
import { ApiError, get, post, put } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import { companyStatusLabel } from '../../lib/labels';
import type { CompanyMine, StudyProgramRef } from '../../lib/types';

const fields = [
  'name',
  'industry',
  'npwp',
  'address',
  'city',
  'province',
  'website',
  'description',
  'contactName',
  'contactPosition',
  'contactEmail',
  'contactPhone',
] as const;
type FormState = Record<(typeof fields)[number], string> & { studyProgramIds: string[] };

const fieldLabel: Record<string, string> = {
  name: 'Nama perusahaan',
  industry: 'Bidang industri',
  address: 'Alamat',
  city: 'Kota',
  province: 'Provinsi',
  contactName: 'nama kontak korespondensi',
  contactPhone: 'nomor kontak korespondensi',
  studyPrograms: 'prodi yang dibutuhkan',
};

const emptyForm = (): FormState => ({ ...(Object.fromEntries(fields.map((f) => [f, ''])) as Record<(typeof fields)[number], string>), studyProgramIds: [] });

export function CompanyPage() {
  const { reload, user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['company'], queryFn: () => get<CompanyMine>('/employer/company') });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    const c = query.data.company;
    setForm({
      ...(Object.fromEntries(fields.map((f) => [f, c[f] ?? ''])) as Record<(typeof fields)[number], string>),
      studyProgramIds: c.studyPrograms.map((p) => p.studyProgramId),
    });
  }, [query.data]);

  const save = useMutation({
    mutationFn: () =>
      put<CompanyMine>('/employer/company', {
        ...Object.fromEntries(fields.map((f) => [f, form[f].trim() || undefined])),
        studyProgramIds: form.studyProgramIds,
      }),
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
  const set = (k: (typeof fields)[number]) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  const toggleProgram = (id: string) => {
    setSaved(false);
    setForm((f) => ({ ...f, studyProgramIds: f.studyProgramIds.includes(id) ? f.studyProgramIds.filter((x) => x !== id) : [...f.studyProgramIds, id] }));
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

        <form className="mt-6 flex flex-col gap-8" onSubmit={onSubmit}>
          <section className="flex flex-col gap-5" aria-labelledby="profil-title">
            <h2 id="profil-title" className="text-h5">Profil perusahaan</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Nama perusahaan" required>
                {(p) => <Input {...p} value={form.name} onChange={set('name')} disabled={!editable} />}
              </Field>
              <Field label="Bidang industri" required>
                {(p) => <Input {...p} value={form.industry} onChange={set('industry')} disabled={!editable} placeholder="Contoh: Manufaktur otomotif" />}
              </Field>
            </div>
            <Field label="NPWP" hint="Opsional.">
              {(p) => <Input {...p} value={form.npwp} onChange={set('npwp')} disabled={!editable} />}
            </Field>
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
          </section>

          <section className="flex flex-col gap-5" aria-labelledby="korespondensi-title">
            <div>
              <h2 id="korespondensi-title" className="text-h5">Korespondensi</h2>
              <p className="mt-1 text-body-sm text-steel">Orang yang dihubungi admin kampus untuk verifikasi dan urusan kerja sama. Tidak ditampilkan ke alumni.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Nama kontak" required>
                {(p) => <Input {...p} value={form.contactName} onChange={set('contactName')} autoComplete="name" disabled={!editable} />}
              </Field>
              <Field label="Jabatan">
                {(p) => <Input {...p} value={form.contactPosition} onChange={set('contactPosition')} placeholder="Contoh: HR Manager" disabled={!editable} />}
              </Field>
              <Field label="Nomor telepon / WhatsApp" hint="Contoh 62812xxxxxxx atau 022xxxxxxx" required>
                {(p) => <Input {...p} type="tel" inputMode="tel" value={form.contactPhone} onChange={set('contactPhone')} autoComplete="tel" disabled={!editable} />}
              </Field>
              <Field label="Email kontak">
                {(p) => <Input {...p} type="email" value={form.contactEmail} onChange={set('contactEmail')} autoComplete="email" disabled={!editable} />}
              </Field>
            </div>
          </section>

          <section aria-labelledby="prodi-title">
            <fieldset disabled={!editable}>
              <legend id="prodi-title" className="text-h5">Prodi yang dibutuhkan</legend>
              <p className="mt-1 text-body-sm text-steel">Pilih satu atau lebih. Admin kampus memakai ini untuk mencocokkan perusahaan dengan lulusan dan rencana kerja sama.</p>
              {programs.isPending ? (
                <p className="mt-3 text-body-sm text-steel">Memuat daftar prodi…</p>
              ) : programs.isError ? (
                <div className="mt-3"><Notice tone="error">Daftar prodi gagal dimuat. Muat ulang halaman.</Notice></div>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {programs.data.map((p) => (
                    <Checkbox key={p.id} label={`${p.level} ${p.name}`} checked={form.studyProgramIds.includes(p.id)} onChange={() => toggleProgram(p.id)} />
                  ))}
                </div>
              )}
              <p className="mt-2 text-caption text-steel" aria-live="polite">{form.studyProgramIds.length} prodi dipilih</p>
            </fieldset>
          </section>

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
        {company.status === 'approved' && (
          <Card>
            <h2 className="text-h5">Kerja sama dengan kampus</h2>
            <p className="mt-2 text-body-sm text-steel">Ajukan magang, rekrutmen, penelitian, pelatihan, atau praktisi mengajar.</p>
            <ButtonLink to="/perusahaan/kerja-sama" variant="secondary" className="mt-4 w-full">Ajukan kerja sama</ButtonLink>
          </Card>
        )}
        <CampusContacts compact />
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
        Anda bisa memasang lowongan, meninjau pelamar, dan mengajukan kerja sama.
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
  return <Notice tone="info" title="Langkah berikutnya">Lengkapi profil, kontak korespondensi, dan prodi yang dibutuhkan, simpan, lalu ajukan verifikasi.</Notice>;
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
