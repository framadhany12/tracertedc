import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Field, Input, Notice, PageHeader } from '../../components/ui';
import { get, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function PrivacyPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const exportData = useMutation({
    mutationFn: async () => {
      const data = await get<unknown>('/alumni/privacy/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'data-pribadi-tracer-tedc.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const remove = useMutation({
    mutationFn: () => post('/alumni/privacy/delete-account', { password, confirmation }),
    onSuccess: async () => {
      await logout();
      navigate('/masuk', { replace: true });
    },
  });

  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Akun" title="Privasi data">
        Hak Anda sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi.
      </PageHeader>

      <Card>
        <h2 className="text-h5">Unduh salinan data</h2>
        <p className="mt-2 text-body-sm text-steel">Berisi identitas, kontak, persetujuan, jawaban kuesioner, riwayat karier, dokumen, dan lamaran Anda dalam format JSON.</p>
        {exportData.error && <div className="mt-3"><Notice tone="error">{(exportData.error as Error).message}</Notice></div>}
        <Button className="mt-4" variant="secondary" busy={exportData.isPending} onClick={() => exportData.mutate()}>
          Unduh data saya
        </Button>
      </Card>

      <Card className="mt-6 border-error">
        <h2 className="text-h5">Hapus akun</h2>
        <p className="mt-2 text-body-sm text-charcoal">
          Nama, NIM, kontak, CV, sertifikasi, dan keahlian dihapus permanen, dan Anda tidak bisa masuk lagi. Jawaban tracer dan riwayat karier tetap disimpan tanpa identitas untuk statistik lulusan kampus. Tindakan ini tidak bisa dibatalkan.
        </p>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate();
          }}
        >
          <Field label="Kata sandi" required>
            {(p) => <Input {...p} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />}
          </Field>
          <Field label="Ketik HAPUS AKUN untuk mengonfirmasi" required>
            {(p) => <Input {...p} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" />}
          </Field>
          {remove.error && <Notice tone="error">{(remove.error as Error).message}</Notice>}
          <div>
            <Button type="submit" variant="danger" busy={remove.isPending} disabled={!password || confirmation.trim().toUpperCase() !== 'HAPUS AKUN'}>
              Hapus akun saya
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
