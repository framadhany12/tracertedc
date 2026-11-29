import { useMutation, useQuery } from '@tanstack/react-query';
import type { MeResponse } from '@tracer/shared';
import { FormEvent, ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Brand } from '../../components/Brand';
import { Button, ButtonLink, Card, Checkbox, Field, Input, Loading, Meta, Mono, Notice } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { homePathFor, useAuth } from '../../lib/auth';
import { normalizePhone } from '../../lib/format';

const PASSWORD_HINT = 'Minimal 8 karakter, berisi huruf dan angka.';
const passwordOk = (p: string) => /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(p);

function AuthLayout({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-surface-soft px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-[560px]">
        <Link to="/masuk" aria-label="Ke halaman masuk">
          <Brand />
        </Link>
        <h1 className="mt-8 text-h4 sm:text-h3">{title}</h1>
        {intro && <div className="mt-2 text-body-md text-steel">{intro}</div>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

function TokenExpired({ what }: { what: string }) {
  return (
    <AuthLayout title={`Tautan ${what} tidak berlaku`}>
      <Notice tone="warn" action={<ButtonLink to="/lupa-sandi">Minta tautan baru</ButtonLink>}>
        Tautan sudah kedaluwarsa atau sudah dipakai. Minta tautan baru dengan NIM atau email Anda.
      </Notice>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- B4 aktivasi

interface ActivationInfo {
  name: string;
  nim: string | null;
  email: string | null;
  phone: string | null;
  studyProgram: string | null;
  consentVersion: string;
}

export function ActivationPage() {
  const { token } = useParams();
  const { startSession } = useAuth();
  const navigate = useNavigate();
  const info = useQuery({ queryKey: ['activation', token], queryFn: () => get<ActivationInfo>(`/auth/activation/${token}`), retry: false });
  const [form, setForm] = useState({ password: '', confirm: '', email: '', phone: '', emailCode: '', phoneCode: '', consent: false });
  const [sent, setSent] = useState<{ email?: string; whatsapp?: string }>({});
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const otp = useMutation({
    mutationFn: (channel: 'email' | 'whatsapp') =>
      post<{ target: string }>(`/auth/activation/${token}/otp`, { channel, target: channel === 'email' ? form.email : form.phone }).then((r) => ({ channel, ...r })),
    onSuccess: (r) => setSent((s) => ({ ...s, [r.channel]: r.target })),
  });
  const activate = useMutation({
    mutationFn: () =>
      post<{ accessToken: string; user: MeResponse }>(`/auth/activation/${token}`, {
        password: form.password,
        email: emailChanged ? form.email : undefined,
        phone: phoneChanged ? form.phone : undefined,
        emailCode: form.emailCode || undefined,
        phoneCode: form.phoneCode || undefined,
        consent: form.consent,
      }),
    onSuccess: (s) => {
      startSession(s);
      navigate(homePathFor(s.user), { replace: true });
    },
  });

  if (info.isPending) return <Loading what="tautan aktivasi" />;
  if (info.isError) return <TokenExpired what="aktivasi" />;
  const i = info.data;
  const emailChanged = !!form.email.trim() && form.email.trim().toLowerCase() !== (i.email ?? '');
  const phoneChanged = !!form.phone.trim() && normalizePhone(form.phone) !== (i.phone ?? '');
  const ready = passwordOk(form.password) && form.password === form.confirm && form.consent && (!emailChanged || form.emailCode.length === 6) && (!phoneChanged || form.phoneCode.length === 6);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    activate.mutate();
  }

  return (
    <AuthLayout title="Aktifkan akun" intro={`Halo ${i.name}. Buat kata sandi dan pastikan kontak Anda benar; kampus memakainya untuk mengirim informasi tracer study.`}>
      <Card>
        <Meta items={[['NIM', i.nim ? <Mono key="n">{i.nim}</Mono> : ''], ['Program studi', i.studyProgram]]} />
        <form className="mt-6 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
          <Field label="Kata sandi baru" hint={PASSWORD_HINT} required error={form.password && !passwordOk(form.password) ? PASSWORD_HINT : undefined}>
            {(p) => <Input {...p} type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />}
          </Field>
          <Field label="Ulangi kata sandi" required error={form.confirm && form.confirm !== form.password ? 'Kata sandi tidak sama.' : undefined}>
            {(p) => <Input {...p} type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />}
          </Field>

          <fieldset className="flex flex-col gap-4 rounded-xl border border-hairline bg-panel p-4">
            <legend className="px-1 text-body-sm font-medium text-ink">Kontak</legend>
            <p className="text-body-sm text-steel">
              Terdaftar: {[i.email, i.phone].filter(Boolean).join(' · ') || 'belum ada kontak'}. Isi kolom di bawah hanya bila ingin mengganti; kontak baru diverifikasi dengan kode.
            </p>
            <Field label="Email baru">
              {(p) => <Input {...p} type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder={i.email ?? 'email@contoh.com'} />}
            </Field>
            {emailChanged && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Button type="button" variant="secondary" busy={otp.isPending && otp.variables === 'email'} onClick={() => otp.mutate('email')}>
                  {sent.email ? 'Kirim ulang kode' : 'Kirim kode ke email'}
                </Button>
                <div className="flex-1">
                  <Field label="Kode dari email" required>
                    {(p) => <Input {...p} inputMode="numeric" maxLength={6} value={form.emailCode} onChange={set('emailCode')} autoComplete="one-time-code" />}
                  </Field>
                </div>
              </div>
            )}
            <Field label="Nomor WhatsApp baru" hint="Format 08xx atau 62xx.">
              {(p) => <Input {...p} type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder={i.phone ?? '0812xxxxxxxx'} />}
            </Field>
            {phoneChanged && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Button type="button" variant="secondary" busy={otp.isPending && otp.variables === 'whatsapp'} onClick={() => otp.mutate('whatsapp')}>
                  {sent.whatsapp ? 'Kirim ulang kode' : 'Kirim kode ke WhatsApp'}
                </Button>
                <div className="flex-1">
                  <Field label="Kode dari WhatsApp" required>
                    {(p) => <Input {...p} inputMode="numeric" maxLength={6} value={form.phoneCode} onChange={set('phoneCode')} autoComplete="one-time-code" />}
                  </Field>
                </div>
              </div>
            )}
            {otp.error && <Notice tone="error">{(otp.error as Error).message}</Notice>}
          </fieldset>

          <div className="rounded-lg bg-surface p-4 text-body-sm text-charcoal">
            <p>
              Politeknik TEDC memproses data pribadi Anda (identitas, kontak, jawaban kuesioner, dan riwayat karier) untuk pelaporan tracer study ke Kemdiktisaintek, statistik lulusan, dan layanan karier alumni, sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi. Kontak Anda tidak dibagikan ke perusahaan kecuali Anda melamar atau menerima undangan. Anda bisa mengunduh atau menghapus data kapan saja dari menu Privasi.
            </p>
            <div className="mt-3">
              <Checkbox label="Saya menyetujui pemrosesan data pribadi di atas" hint={`Versi pernyataan ${i.consentVersion}`} checked={form.consent} onChange={(e) => setForm((f) => ({ ...f, consent: e.target.checked }))} />
            </div>
          </div>

          {activate.error && <Notice tone="error">{(activate.error as Error).message}</Notice>}
          <Button type="submit" busy={activate.isPending} disabled={!ready}>
            Aktifkan akun
          </Button>
        </form>
      </Card>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- B5 lupa & reset

export function ForgotPage() {
  const [identifier, setIdentifier] = useState('');
  const forgot = useMutation({ mutationFn: () => post<{ message: string }>('/auth/forgot', { identifier }) });
  return (
    <AuthLayout title="Lupa kata sandi" intro="Masukkan NIM atau email. Bila akun belum aktif, kami kirim ulang tautan aktivasi; bila sudah aktif, tautan atur ulang kata sandi.">
      <Card>
        {forgot.isSuccess ? (
          <Notice tone="success" action={<ButtonLink to="/masuk" variant="secondary">Ke halaman masuk</ButtonLink>}>
            {forgot.data.message}
          </Notice>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              forgot.mutate();
            }}
          >
            <Field label="NIM atau email" required>
              {(p) => <Input {...p} value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" />}
            </Field>
            {forgot.error && <Notice tone="error">{(forgot.error as Error).message}</Notice>}
            <Button type="submit" busy={forgot.isPending} disabled={identifier.trim().length < 3}>
              Kirim tautan
            </Button>
          </form>
        )}
      </Card>
    </AuthLayout>
  );
}

export function ResetPage() {
  const { token } = useParams();
  const check = useQuery({ queryKey: ['reset', token], queryFn: () => get<{ name: string }>(`/auth/reset/${token}`), retry: false });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const reset = useMutation({ mutationFn: () => post<{ message: string }>(`/auth/reset/${token}`, { password }) });

  if (check.isPending) return <Loading what="tautan" />;
  if (check.isError) return <TokenExpired what="atur ulang kata sandi" />;
  return (
    <AuthLayout title="Buat kata sandi baru" intro={`Untuk akun ${check.data.name}. Semua sesi lama akan keluar otomatis.`}>
      <Card>
        {reset.isSuccess ? (
          <Notice tone="success" action={<ButtonLink to="/masuk">Masuk</ButtonLink>}>
            {reset.data.message}
          </Notice>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              reset.mutate();
            }}
          >
            <Field label="Kata sandi baru" hint={PASSWORD_HINT} required>
              {(p) => <Input {...p} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />}
            </Field>
            <Field label="Ulangi kata sandi" required error={confirm && confirm !== password ? 'Kata sandi tidak sama.' : undefined}>
              {(p) => <Input {...p} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />}
            </Field>
            {reset.error && <Notice tone="error">{(reset.error as Error).message}</Notice>}
            <Button type="submit" busy={reset.isPending} disabled={!passwordOk(password) || password !== confirm}>
              Simpan kata sandi
            </Button>
          </form>
        )}
      </Card>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------- D1 verifikasi email

export function VerifyEmailPage() {
  const { token } = useParams();
  const { user, reload } = useAuth();
  const verify = useQuery({
    queryKey: ['verify-email', token],
    queryFn: async () => {
      const r = await post<{ message: string }>(`/auth/verify-email/${token}`);
      if (user) await reload();
      return r;
    },
    retry: false,
    staleTime: Infinity,
  });
  return (
    <AuthLayout title="Verifikasi email perusahaan">
      {verify.isPending ? (
        <Loading what="verifikasi" />
      ) : verify.isError ? (
        <Notice tone="warn" action={<ButtonLink to={user ? '/perusahaan' : '/masuk'} variant="secondary">{user ? 'Ke profil perusahaan' : 'Masuk'}</ButtonLink>}>
          {verify.error instanceof ApiError ? verify.error.message : 'Verifikasi gagal.'}
        </Notice>
      ) : (
        <Notice tone="success" action={<ButtonLink to={user ? '/perusahaan' : '/masuk'}>{user ? 'Lanjutkan ke profil perusahaan' : 'Masuk'}</ButtonLink>}>
          Email terverifikasi. Lengkapi profil, kontak korespondensi, dan prodi yang dibutuhkan, lalu ajukan verifikasi perusahaan.
        </Notice>
      )}
    </AuthLayout>
  );
}
