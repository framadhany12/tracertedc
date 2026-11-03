import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Checkbox, Field, Input, Mono, Notice, PageHeader } from '../components/ui';
import { post, put } from '../lib/api';
import { homePathFor, useAuth } from '../lib/auth';
import type { MeResponse } from '@tracer/shared';

export function SecurityPage() {
  const { user, reload } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const setup = useMutation({ mutationFn: () => post<{ secret: string; qr: string }>('/auth/2fa/setup') });
  const verify = useMutation({
    mutationFn: () => post<MeResponse>('/auth/2fa/verify', { code }),
    onSuccess: async (me) => {
      await reload();
      navigate(homePathFor(me), { replace: true });
    },
  });
  if (!user) return null;
  const isAdmin = user.role === 'super_admin' || user.role === 'admin_tracer';

  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Akun" title="Keamanan akun">
        {user.mustChangePassword
          ? 'Akun Anda diaktifkan admin dengan sandi sementara. Ganti dengan sandi milik Anda sendiri untuk melanjutkan.'
          : user.twoFactorSetupRequired
            ? 'Akun super admin wajib memakai autentikasi dua langkah. Aktifkan sekarang untuk melanjutkan.'
            : 'Kelola kata sandi dan autentikasi dua langkah akun Anda.'}
      </PageHeader>

      <ChangePassword />

      {!user.mustChangePassword && <h2 className="mb-3 mt-10 text-h5">Autentikasi dua langkah</h2>}

      {user.mustChangePassword ? null : !isAdmin ? (
        <Notice tone="info">Autentikasi dua langkah tersedia untuk akun admin.</Notice>
      ) : user.twoFactorEnabled ? (
        <Notice tone="success" title="Autentikasi dua langkah aktif">Kode dari aplikasi autentikator diminta setiap kali Anda masuk.</Notice>
      ) : !setup.data ? (
        <Card>
          <h2 className="text-h5">Siapkan aplikasi autentikator</h2>
          <p className="mt-2 text-body-sm text-steel">Pasang Google Authenticator, Microsoft Authenticator, atau aplikasi TOTP lain di ponsel Anda.</p>
          {setup.error && (
            <div className="mt-3">
              <Notice tone="error">{(setup.error as Error).message}</Notice>
            </div>
          )}
          <Button className="mt-4" busy={setup.isPending} onClick={() => setup.mutate()}>
            Mulai pengaturan
          </Button>
        </Card>
      ) : (
        <Card>
          <h2 className="text-h5">Pindai kode QR</h2>
          <div className="mt-4 flex flex-col gap-6 sm:flex-row">
            <img src={setup.data.qr} alt="Kode QR untuk aplikasi autentikator" width={180} height={180} className="rounded-md border border-hairline bg-white p-2" />
            <div className="text-body-sm text-charcoal">
              <p>Tidak bisa memindai? Masukkan kunci ini secara manual:</p>
              <p className="mt-2 break-all">
                <Mono>{setup.data.secret}</Mono>
              </p>
            </div>
          </div>
          <form
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              verify.mutate();
            }}
          >
            <div className="flex-1">
              <Field label="Kode 6 digit dari aplikasi" required>
                {(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />}
              </Field>
            </div>
            <Button type="submit" busy={verify.isPending} disabled={code.length !== 6}>
              Aktifkan
            </Button>
          </form>
          {verify.error && (
            <div className="mt-3">
              <Notice tone="error">{(verify.error as Error).message}</Notice>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/** Ganti sandi. Untuk sandi sementara dari admin, alumni juga menyetujui pemrosesan data pribadi di sini. */
function ChangePassword() {
  const { user, reload } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '', consent: false });
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: () => put('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword, consent: form.consent || undefined }),
    onSuccess: async () => {
      const wasForced = user?.mustChangePassword;
      setForm({ currentPassword: '', newPassword: '', confirm: '', consent: false });
      setDone(true);
      await reload();
      if (wasForced && user) navigate(homePathFor({ ...user, mustChangePassword: false, consentRequired: false }), { replace: true });
    },
  });
  if (!user) return null;
  const strong = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(form.newPassword);
  const match = form.newPassword === form.confirm;
  const needConsent = user.consentRequired;
  const set = (k: 'currentPassword' | 'newPassword' | 'confirm') => (e: { target: { value: string } }) => {
    setDone(false);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  return (
    <Card className={user.mustChangePassword ? 'border-brand-strong' : undefined}>
      <h2 className="text-h5">Ganti kata sandi</h2>
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field label={user.mustChangePassword ? 'Sandi sementara dari admin' : 'Kata sandi saat ini'} required>
          {(p) => <Input {...p} type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />}
        </Field>
        <Field label="Kata sandi baru" hint="Minimal 8 karakter, berisi huruf dan angka." error={form.newPassword && !strong ? 'Belum memenuhi syarat.' : undefined} required>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} />}
        </Field>
        <Field label="Ulangi kata sandi baru" error={form.confirm && !match ? 'Tidak sama dengan kata sandi baru.' : undefined} required>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />}
        </Field>
        {needConsent && (
          <div className="rounded-lg bg-surface p-4 text-body-sm text-charcoal">
            <p>
              Politeknik TEDC memproses data pribadi Anda (identitas, kontak, jawaban kuesioner, dan riwayat karier) untuk pelaporan tracer study ke Kemdiktisaintek, statistik lulusan, dan layanan karier alumni, sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi. Kontak Anda tidak dibagikan ke perusahaan kecuali Anda melamar atau menerima undangan. Anda bisa mengunduh atau menghapus data kapan saja dari menu Privasi.
            </p>
            <div className="mt-3">
              <Checkbox label="Saya menyetujui pemrosesan data pribadi di atas" checked={form.consent} onChange={(e) => setForm((f) => ({ ...f, consent: e.target.checked }))} />
            </div>
          </div>
        )}
        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        {done && !save.error && <Notice tone="success">Kata sandi berhasil diganti.</Notice>}
        <div>
          <Button type="submit" busy={save.isPending} disabled={!form.currentPassword || !strong || !match || (needConsent && !form.consent)}>
            Simpan kata sandi baru
          </Button>
        </div>
      </form>
    </Card>
  );
}

