import { useMutation } from '@tanstack/react-query';
import { Button, Card, Notice, PageHeader } from '../../components/ui';
import { get } from '../../lib/api';

export function PrivacyPage() {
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
    </div>
  );
}
