import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Field, Input, Notice } from '../../components/ui';
import { post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PublicLayout } from '../public/PublicLayout';

const empty = { picName: '', email: '', phone: '', password: '', companyName: '' };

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
      await post('/employer/register', { ...form, phone: form.phone || undefined });
      await login(form.email, form.password);
      navigate('/perusahaan', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pendaftaran gagal.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicLayout>
      <div className="bg-surface-soft px-4 py-10 sm:px-8">
        <div className="mx-auto max-w-[560px]">
          <h1 className="text-h4 sm:text-h3">Daftarkan perusahaan</h1>
          <p className="mt-2 text-body-md text-steel">
            Setelah mendaftar, lengkapi profil, kontak korespondensi, dan prodi yang dibutuhkan, lalu ajukan verifikasi. Lowongan bisa dipasang setelah admin kampus menyetujui.
          </p>
          <Card className="mt-6">
            <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
              <Field label="Nama perusahaan" required>
                {(p) => <Input {...p} value={form.companyName} onChange={set('companyName')} autoComplete="organization" />}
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
          <p className="mt-4 text-center text-body-sm text-steel">
            Sudah punya akun?{' '}
            <Link to="/masuk" className="font-medium text-ink underline underline-offset-4">Masuk di sini</Link>.
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}
