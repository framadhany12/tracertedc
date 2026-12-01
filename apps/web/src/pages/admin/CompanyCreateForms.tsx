import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Button, Checkbox, Field, Input, Modal, Notice, Textarea } from '../../components/ui';
import { RegionFields } from '../../components/RegionFields';
import { get, post } from '../../lib/api';
import type { StudyProgramRef } from '../../lib/types';

const emptyAccount = { name: '', email: '', phone: '', password: '' };
type AccountForm = typeof emptyAccount;

/** Sandi sementara acak yang memenuhi aturan (huruf + angka); admin menyampaikannya ke perusahaan. */
function generatePassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (set: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('');
  return `${pick(letters, 6)}${pick(digits, 3)}${pick(letters, 1)}`;
}

const accountBody = (a: AccountForm) => ({ name: a.name.trim(), email: a.email.trim(), phone: a.phone.trim() || undefined, password: a.password });
const accountReady = (a: AccountForm) => a.name.trim().length >= 3 && a.email.trim() && a.password.length >= 8;

function AccountFields({ value, onChange }: { value: AccountForm; onChange: (v: AccountForm) => void }) {
  const set = (k: keyof AccountForm) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Nama penanggung jawab" required>{(p) => <Input {...p} value={value.name} onChange={set('name')} autoComplete="off" />}</Field>
      <Field label="Email login" required>{(p) => <Input {...p} type="email" value={value.email} onChange={set('email')} autoComplete="off" />}</Field>
      <Field label="Nomor HP" hint="Format 62xxxxxxxxxx">{(p) => <Input {...p} type="tel" inputMode="tel" value={value.phone} onChange={set('phone')} placeholder="62812xxxxxxxx" />}</Field>
      <Field label="Sandi sementara" hint="Minimal 8 karakter, huruf dan angka. Wajib diganti saat pertama masuk." required>
        {(p) => (
          <div className="flex gap-2">
            <Input {...p} className="flex-1 font-mono" value={value.password} onChange={set('password')} autoComplete="new-password" />
            <Button type="button" variant="secondary" onClick={() => onChange({ ...value, password: generatePassword() })}>Buat acak</Button>
          </div>
        )}
      </Field>
    </div>
  );
}

/** Ringkasan akun setelah dibuat: sandi hanya tampil sekali, admin menyampaikannya lewat kanal resmi. */
function AccountCreated({ email, password }: { email: string; password: string }) {
  return (
    <Notice tone="success" title="Akun login dibuat">
      Sampaikan ke perusahaan: masuk dengan email <strong>{email}</strong> dan sandi sementara <code className="rounded bg-surface px-1 font-mono">{password}</code>. Sandi ini hanya tampil sekarang dan wajib diganti saat pertama masuk.
    </Notice>
  );
}

const emptyCompany = {
  name: '',
  industry: '',
  address: '',
  city: '',
  province: '',
  website: '',
  description: '',
  contactName: '',
  contactPosition: '',
  contactPhone: '',
  contactEmail: '',
};

/** Admin mendaftarkan perusahaan mitra secara langsung; perusahaan langsung terverifikasi. */
export function CreateCompanyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs'), enabled: open });
  const [form, setForm] = useState(emptyCompany);
  const [programIds, setProgramIds] = useState<string[]>([]);
  const [withAccount, setWithAccount] = useState(false);
  const [account, setAccount] = useState(emptyAccount);
  const [done, setDone] = useState<{ name: string; email?: string; password?: string } | null>(null);

  const save = useMutation({
    mutationFn: () =>
      post<{ name: string; account: { email: string } | null }>('/admin/companies', {
        ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || undefined])),
        studyProgramIds: programIds,
        account: withAccount ? accountBody(account) : undefined,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
      setDone({ name: r.name, email: r.account?.email, password: r.account ? account.password : undefined });
    },
  });
  const close = () => {
    setForm(emptyCompany);
    setProgramIds([]);
    setWithAccount(false);
    setAccount(emptyAccount);
    setDone(null);
    save.reset();
    onClose();
  };
  const set = (k: keyof typeof emptyCompany) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (id: string) => setProgramIds((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const ready = form.name.trim().length >= 2 && (!withAccount || accountReady(account));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (ready) save.mutate();
  }

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={done ? 'Perusahaan ditambahkan' : 'Tambah perusahaan'}
      description={done ? undefined : 'Perusahaan yang Anda daftarkan langsung terverifikasi dan bisa memasang lowongan.'}
      footer={
        done ? (
          <Button onClick={close}>Selesai</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>Batal</Button>
            <Button type="submit" form="create-company" busy={save.isPending} disabled={!ready}>Simpan perusahaan</Button>
          </>
        )
      }
    >
      {done ? (
        <div className="flex flex-col gap-4">
          <p className="text-body-md text-ink">{done.name} sudah terdaftar dan berstatus terverifikasi.</p>
          {done.email && done.password ? (
            <AccountCreated email={done.email} password={done.password} />
          ) : (
            <p className="text-body-sm text-steel">Belum ada akun login. Buatkan nanti dari detail perusahaan bila perusahaan perlu mengelola lowongan sendiri.</p>
          )}
        </div>
      ) : (
        <form id="create-company" className="flex flex-col gap-6" onSubmit={onSubmit}>
          <section className="flex flex-col gap-4">
            <h3 className="eyebrow">Profil</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama perusahaan" required>{(p) => <Input {...p} value={form.name} onChange={set('name')} autoFocus />}</Field>
              <Field label="Bidang industri">{(p) => <Input {...p} value={form.industry} onChange={set('industry')} placeholder="Contoh: Manufaktur otomotif" />}</Field>
            </div>
            <Field label="Alamat">{(p) => <Textarea {...p} value={form.address} onChange={set('address')} rows={2} />}</Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <RegionFields province={form.province} city={form.city} onChange={(r) => setForm((f) => ({ ...f, ...r }))} />
              <Field label="Situs web">{(p) => <Input {...p} type="url" value={form.website} onChange={set('website')} placeholder="https://" />}</Field>
            </div>
            <Field label="Tentang perusahaan">{(p) => <Textarea {...p} value={form.description} onChange={set('description')} rows={3} />}</Field>
          </section>

          <section className="flex flex-col gap-4">
            <h3 className="eyebrow">Korespondensi</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama kontak">{(p) => <Input {...p} value={form.contactName} onChange={set('contactName')} />}</Field>
              <Field label="Jabatan">{(p) => <Input {...p} value={form.contactPosition} onChange={set('contactPosition')} />}</Field>
              <Field label="Telepon / WhatsApp">{(p) => <Input {...p} type="tel" value={form.contactPhone} onChange={set('contactPhone')} />}</Field>
              <Field label="Email kontak">{(p) => <Input {...p} type="email" value={form.contactEmail} onChange={set('contactEmail')} />}</Field>
            </div>
          </section>

          <fieldset>
            <legend className="eyebrow">Prodi yang dibutuhkan</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {programs.data?.map((p) => (
                <Checkbox key={p.id} label={`${p.level} ${p.name}`} checked={programIds.includes(p.id)} onChange={() => toggle(p.id)} />
              ))}
            </div>
          </fieldset>

          <section className="flex flex-col gap-4 rounded-lg border border-hairline p-4">
            <Checkbox
              label="Buatkan akun login untuk perusahaan"
              hint="Agar perusahaan bisa mengelola lowongan dan pelamar sendiri. Bisa juga dibuat nanti."
              checked={withAccount}
              onChange={(e) => {
                setWithAccount(e.target.checked);
                if (e.target.checked && !account.password) setAccount((a) => ({ ...a, password: generatePassword() }));
              }}
            />
            {withAccount && <AccountFields value={account} onChange={setAccount} />}
          </section>

          {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        </form>
      )}
    </Modal>
  );
}

/** Untuk perusahaan yang didaftarkan admin tanpa akun: buatkan akun pemilik. */
export function CreateAccountSection({ companyId }: { companyId: string }) {
  const queryClient = useQueryClient();
  const [account, setAccount] = useState(() => ({ ...emptyAccount, password: generatePassword() }));
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);
  const create = useMutation({
    mutationFn: () => post<{ email: string }>(`/admin/companies/${companyId}/account`, accountBody(account)),
    onSuccess: (r) => {
      setShown({ email: r.email, password: account.password });
      queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
    },
  });

  if (shown) return <AccountCreated email={shown.email} password={shown.password} />;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-hairline bg-surface-soft p-4">
      <p className="text-body-sm text-charcoal">Perusahaan ini belum punya akun login. Buatkan akun pemilik agar mereka bisa memasang lowongan dan meninjau pelamar sendiri.</p>
      <AccountFields value={account} onChange={setAccount} />
      {create.error && <Notice tone="error">{(create.error as Error).message}</Notice>}
      <div>
        <Button busy={create.isPending} disabled={!accountReady(account)} onClick={() => create.mutate()}>Buat akun login</Button>
      </div>
    </div>
  );
}

/**
 * Reset sandi akun perusahaan oleh admin. Sandi baru bersifat sementara (wajib diganti saat masuk)
 * dan hanya ditampilkan sekali; semua sesi akun itu dikeluarkan.
 */
export function ResetMemberPassword({ companyId, member, onDone }: { companyId: string; member: { userId: string; name: string; email: string | null }; onDone: () => void }) {
  const [password, setPassword] = useState(generatePassword);
  const [shown, setShown] = useState<{ email: string | null; password: string } | null>(null);
  const reset = useMutation({
    mutationFn: () => post<{ email: string | null }>(`/admin/companies/${companyId}/members/${member.userId}/password`, { password }),
    onSuccess: (r) => setShown({ email: r.email, password }),
  });

  if (shown) {
    return (
      <Notice tone="success" title="Sandi direset" action={<Button variant="secondary" onClick={onDone}>Tutup</Button>}>
        Sampaikan ke {member.name}: masuk dengan email <strong>{shown.email ?? '—'}</strong> dan sandi sementara{' '}
        <code className="rounded bg-surface px-1 font-mono">{shown.password}</code>. Sandi ini hanya tampil sekarang dan wajib diganti saat masuk.
      </Notice>
    );
  }
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-hairline bg-surface-soft p-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        reset.mutate();
      }}
    >
      <p className="text-body-sm text-charcoal">
        Reset sandi akun <strong>{member.name}</strong>{member.email ? ` (${member.email})` : ''}. Sandi lama tidak berlaku lagi dan semua sesi akun ini dikeluarkan.
      </p>
      <Field label="Sandi sementara baru" hint="Minimal 8 karakter, huruf dan angka. Wajib diganti saat masuk." required>
        {(p) => (
          <div className="flex gap-2">
            <Input {...p} className="flex-1 font-mono" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            <Button type="button" variant="secondary" onClick={() => setPassword(generatePassword())}>Buat acak</Button>
          </div>
        )}
      </Field>
      {reset.error && <Notice tone="error">{(reset.error as Error).message}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" busy={reset.isPending} disabled={!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)}>Reset sandi</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Batal</Button>
      </div>
    </form>
  );
}
