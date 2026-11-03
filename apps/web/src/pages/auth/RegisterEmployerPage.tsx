import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Field, Input, Notice } from '../../components/ui';
import { post } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const empty = { picName: '', email: '', phone: '', password: '', companyName: '', nib: '' };

export function RegisterEmployerPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await post('/employer/register', { ...form, phone: form.phone || undefined, nib: form.nib || undefined });
      await login(form.email, form.password);
      navigate('/perusahaan', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pendaftaran gagal.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-[560px]">
        <Link to="/masuk" className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">
          Kembali ke halaman masuk
        </Link>
        <h1 className="mt-4 text-h4 sm:text-h3">Daftarkan perusahaan</h1>
        <p className="mt-2 text-body-md text-steel">
          Setelah mendaftar, lengkapi profil perusahaan dan ajukan verifikasi. Lowongan bisa dipasang setelah admin kampus menyetujui.
        </p>
        <Card className="mt-6">
          <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
            <Field label="Nama perusahaan" required>
              {(p) => <Input {...p} value={form.companyName} onChange={set('companyName')} autoComplete="organization" />}
            </Field>
            <Field label="NIB" hint="13 digit Nomor Induk Berusaha. Satu NIB hanya untuk satu akun perusahaan.">
              {(p) => <Input {...p} value={form.nib} onChange={set('nib')} inputMode="numeric" maxLength={13} />}
            </Field>
            <Field label="Nama penanggung jawab" required>
              {(p) => <Input {...p} value={form.picName} onChange={set('picName')} autoComplete="name" />}
            </Field>
            <Field label="Email kantor" required>
              {(p) => <Input {...p} type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder="nama@perusahaan.co.id" />}
            </Field>
            <Field label="Nomor HP" hint="Format 62xxxxxxxxxx">
              {(p) => <Input {...p} type="tel" value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="62812xxxxxxxx" />}
            </Field>
            <Field label="Kata sandi" hint="Minimal 8 karakter, berisi huruf dan angka." required>
              {(p) => <Input {...p} type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />}
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" busy={busy} className="mt-2">
              {busy ? 'Mendaftarkan…' : 'Daftarkan perusahaan'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
