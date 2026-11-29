import type { MeResponse } from '@tracer/shared';
import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { APP_NAME, Brand } from '../../components/Brand';
import { Button, Field, Input, Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { homePathFor, useAuth } from '../../lib/auth';
import { formatTime } from '../../lib/format';

/** Form masuk + langkah 2FA. Dipakai di /masuk dan di beranda. */
export function LoginForm({ compact = false }: { compact?: boolean }) {
  const { login, loginTwoFactor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const proceed = (me: MeResponse) => {
    const from = (location.state as { from?: string } | null)?.from;
    navigate(me.twoFactorSetupRequired ? '/keamanan' : from ?? homePathFor(me), { replace: true });
  };

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_LOCKED' && err.meta?.lockedUntil) {
        setError(`Terlalu banyak percobaan gagal. Coba lagi setelah pukul ${formatTime(String(err.meta.lockedUntil))}.`);
      } else if (err instanceof ApiError && err.code === 'TOKEN_EXPIRED') {
        setChallenge(null);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal masuk.');
      }
    } finally {
      setBusy(false);
    }
  }

  const onPassword = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await login(identifier.trim(), password);
      if (res.kind === '2fa') setChallenge(res.challenge);
      else proceed(res.user);
    });
  };

  const onCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => proceed(await loginTwoFactor(challenge!, code)));
  };

  return (
    <div>
    {!challenge ? (
      <>
        {compact ? <h2 className="text-h4">Masuk</h2> : <h1 className="text-h4 sm:text-h3">Masuk ke Tracer Study</h1>}
        <p className="mt-2 text-body-md text-steel">Sistem mengarahkan Anda ke kuesioner, job portal, atau Dashboard sesuai jenis akun.</p>
        <form className="mt-8 flex flex-col gap-5" onSubmit={onPassword} noValidate>
          <Field label="NIM atau email" required>
            {(p) => <Input {...p} value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" placeholder="NIM atau nama@email.com" />}
          </Field>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="login-password" className="text-body-sm font-medium text-ink">
                Kata sandi<span className="ml-1 text-error" aria-hidden>*</span>
              </label>
              <Link to="/lupa-sandi" className="text-body-sm font-medium text-brand-strong underline-offset-4 hover:underline">
                Lupa kata sandi?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="pr-24"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-1 my-auto flex min-h-10 items-center rounded-md px-3 text-body-sm font-medium text-ink hover:bg-surface"
              >
                {showPassword ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            </div>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" busy={busy} disabled={!identifier || !password} className="w-full">
            {busy ? 'Memeriksa…' : 'Masuk'}
          </Button>
        </form>
        <div className="mt-6 rounded-xl border border-hairline bg-panel p-4 text-body-sm text-charcoal">
          <p>Alumni masuk dengan NIM. Admin dan perusahaan memakai email.</p>
          <p className="mt-2 text-steel">
            Belum punya akun alumni? Akun dibuat kampus; minta tautan aktivasi lewat{' '}
            <Link to="/lupa-sandi" className="font-medium text-ink underline underline-offset-4">halaman ini</Link>. Perusahaan bisa{' '}
            <Link to="/daftar-perusahaan" className="font-medium text-ink underline underline-offset-4">mendaftar di sini</Link>.
          </p>
        </div>
      </>
    ) : (
      <>
        {compact ? <h2 className="text-h4">Kode autentikasi</h2> : <h1 className="text-h4 sm:text-h3">Kode autentikasi</h1>}
        <p className="mt-2 text-body-md text-steel">Buka aplikasi autentikator di ponsel Anda dan masukkan 6 digit kode untuk {APP_NAME}.</p>
        <form className="mt-8 flex flex-col gap-4" onSubmit={onCode} noValidate>
          <Field label="Kode 6 digit" required>
            {(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" busy={busy} disabled={code.length !== 6} className="w-full">Verifikasi</Button>
          <Button type="button" variant="ghost" onClick={() => setChallenge(null)}>Kembali</Button>
        </form>
      </>
    )}
    </div>
  );
}

export function LoginPage() {
  const { user } = useAuth();
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return (
    <div className="hero-sky min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-[440px]">
        <Link to="/" className="inline-flex min-h-11 items-center text-body-sm text-steel hover:text-ink">
          Kembali ke beranda
        </Link>
        <div className="mb-8 mt-6">
          <Brand size="lg" />
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
