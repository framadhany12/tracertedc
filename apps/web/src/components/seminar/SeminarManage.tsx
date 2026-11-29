import { useMutation, useQuery } from '@tanstack/react-query';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { del, download, get, post, put, upload } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { participantTypeLabel, seminarModeLabel, seminarPhaseLabel } from '../../lib/labels';
import type { AdminSeminar, SeminarMode, SeminarPhase, SeminarRegistration } from '../../lib/types';
import { IconButton } from '../IconButton';
import type { IconName } from '../icons';
import { Badge, Button, ErrorState, Field, Input, Loading, Modal, Notice, Select, TableWrap, Textarea } from '../ui';

/** Komponen pengelolaan seminar yang dipakai admin (/admin/seminars) dan perusahaan (/employer/seminars). */
export type SeminarApiBase = '/admin/seminars' | '/employer/seminars';

const phaseTone: Record<SeminarPhase, 'neutral' | 'success' | 'info' | 'warn' | 'error'> = {
  draft: 'neutral',
  pending: 'warn',
  rejected: 'error',
  upcoming: 'success',
  ongoing: 'info',
  completed: 'neutral',
  cancelled: 'error',
};
export const SeminarPhaseBadge = ({ phase }: { phase: SeminarPhase }) => <Badge tone={phaseTone[phase]}>{seminarPhaseLabel[phase]}</Badge>;

export function FlyerThumb({ url }: { url: string | null }) {
  return url ? (
    <img src={url} alt="" className="h-14 w-11 rounded-sm border border-hairline bg-surface object-cover" />
  ) : (
    <span className="flex h-14 w-11 items-center justify-center rounded-sm border border-dashed border-hairline text-caption text-steel">—</span>
  );
}

const FLYER_ACCEPT = 'image/jpeg,image/png,image/webp';
const FLYER_MAX = 5 * 1024 * 1024;

/** <input type="datetime-local"> butuh waktu lokal tanpa zona. */
const toLocalInput = (v: string | null) => {
  if (!v) return '';
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export const exportRegistrations = (base: SeminarApiBase, s: { id: string; title: string }) => {
  const slug = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'seminar';
  return download(`${base}/${s.id}/registrations/export`, `peserta-${slug}.xlsx`);
};

const emptyForm = {
  title: '',
  description: '',
  speaker: '',
  startsAt: '',
  endsAt: '',
  mode: 'offline' as SeminarMode,
  location: '',
  meetingUrl: '',
  quota: '',
  registrationDeadline: '',
};

export function SeminarForm({
  base,
  seminar,
  onClose,
  onSaved,
  note,
}: {
  base: SeminarApiBase;
  seminar: AdminSeminar | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
  /** Keterangan di bawah judul modal untuk seminar baru. */
  note?: string;
}) {
  const [form, setForm] = useState(emptyForm);
  const [flyer, setFlyer] = useState<File | null>(null);
  const [flyerPreview, setFlyerPreview] = useState<string | null>(null);
  const [flyerError, setFlyerError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const existing = seminar && seminar !== 'new' ? seminar : null;
  const existingId = existing?.id;

  // Isi form hanya saat seminar yang dibuka berganti, bukan setiap data daftar dimuat ulang.
  useEffect(() => {
    if (!seminar) return;
    if (seminar === 'new') return setForm(emptyForm);
    setForm({
      title: seminar.title,
      description: seminar.description,
      speaker: seminar.speaker ?? '',
      startsAt: toLocalInput(seminar.startsAt),
      endsAt: toLocalInput(seminar.endsAt),
      mode: seminar.mode,
      location: seminar.location ?? '',
      meetingUrl: seminar.meetingUrl ?? '',
      quota: seminar.quota ? String(seminar.quota) : '',
      registrationDeadline: toLocalInput(seminar.registrationDeadline),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingId, seminar === 'new']);

  useEffect(() => {
    if (!flyer) return setFlyerPreview(null);
    const url = URL.createObjectURL(flyer);
    setFlyerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [flyer]);

  const resetFlyerInput = () => {
    setFlyer(null);
    if (fileRef.current) fileRef.current.value = '';
  };
  const resetFlyer = () => {
    resetFlyerInput();
    setFlyerError(null);
  };

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        title: form.title.trim(),
        description: form.description.trim(),
        speaker: form.speaker.trim(),
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt) ?? '',
        mode: form.mode,
        location: form.location.trim(),
        meetingUrl: form.meetingUrl.trim(),
        quota: form.quota ? Number(form.quota) : '',
        registrationDeadline: fromLocalInput(form.registrationDeadline) ?? '',
      };
      const saved = existing ? await put<AdminSeminar>(`${base}/${existing.id}`, body) : await post<AdminSeminar>(base, body);
      if (flyer) {
        try {
          const fd = new FormData();
          fd.append('file', flyer);
          await upload(`${base}/${saved.id}/flyer`, fd);
        } catch (e) {
          // Data seminar sudah tersimpan; beri tahu bahwa hanya flyer yang gagal.
          throw new Error(`Seminar tersimpan, tetapi flyer gagal diunggah: ${(e as Error).message}`);
        }
      }
      return saved;
    },
    onSuccess: () => {
      onSaved();
      close();
    },
    onError: onSaved,
  });
  const removeFlyer = useMutation({ mutationFn: () => del(`${base}/${existing!.id}/flyer`), onSuccess: onSaved });

  const close = () => {
    save.reset();
    removeFlyer.reset();
    resetFlyer();
    onClose();
  };
  const set = (k: keyof typeof emptyForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function pickFlyer(file: File | undefined) {
    setFlyerError(null);
    if (!file) return setFlyer(null);
    if (!FLYER_ACCEPT.split(',').includes(file.type)) {
      setFlyerError('Flyer harus berupa gambar JPG, PNG, atau WebP.');
      return resetFlyerInput();
    }
    if (file.size > FLYER_MAX) {
      setFlyerError('Ukuran flyer maksimal 5 MB.');
      return resetFlyerInput();
    }
    setFlyer(file);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  const shownFlyer = flyerPreview ?? existing?.flyerUrl ?? null;

  return (
    <Modal
      open={!!seminar}
      onClose={close}
      size="lg"
      title={existing ? 'Ubah seminar' : 'Buat seminar'}
      description={existing ? undefined : note}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button type="submit" form="seminar-form" busy={save.isPending} disabled={!form.title.trim() || !form.startsAt}>Simpan</Button>
        </>
      }
    >
      <form id="seminar-form" className="flex flex-col gap-4" onSubmit={onSubmit}>
        {existing?.status === 'rejected' && existing.reviewNote && (
          <Notice tone="warn" title="Alasan penolakan admin">{existing.reviewNote}</Notice>
        )}
        <Field label="Judul" required>{(p) => <Input {...p} value={form.title} onChange={set('title')} maxLength={200} />}</Field>
        <Field label="Deskripsi" hint="Minimal 20 karakter. Topik, sasaran peserta, dan manfaat." required>
          {(p) => <Textarea {...p} value={form.description} onChange={set('description')} rows={4} />}
        </Field>

        <fieldset className="rounded-lg border border-hairline p-4">
          <legend className="px-1 text-body-sm font-medium text-ink">Flyer</legend>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex h-40 w-32 shrink-0 items-center justify-center overflow-hidden rounded-md border border-hairline bg-surface">
              {shownFlyer ? (
                <img src={shownFlyer} alt={flyerPreview ? 'Pratinjau flyer baru' : 'Flyer saat ini'} className="h-full w-full object-contain" />
              ) : (
                <span className="px-2 text-center text-caption text-steel">Belum ada flyer</span>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Field label={existing?.flyerUrl ? 'Ganti flyer' : 'Unggah flyer'} hint="JPG, PNG, atau WebP, maksimal 5 MB. Disarankan potret 4:5. Diunggah saat Anda menekan Simpan.">
                {(p) => <input {...p} ref={fileRef} type="file" accept={FLYER_ACCEPT} className="file-input" onChange={(e) => pickFlyer(e.target.files?.[0])} />}
              </Field>
              <div className="flex flex-wrap gap-2">
                {flyer && <Button variant="ghost" onClick={resetFlyer}>Batalkan pilihan</Button>}
                {!flyer && existing?.flyerUrl && (
                  <Button variant="ghost" busy={removeFlyer.isPending} onClick={() => removeFlyer.mutate()}>Hapus flyer</Button>
                )}
              </div>
              {flyerError && <Notice tone="error">{flyerError}</Notice>}
              {removeFlyer.error && <Notice tone="error">{(removeFlyer.error as Error).message}</Notice>}
            </div>
          </div>
        </fieldset>

        <Field label="Pembicara">{(p) => <Input {...p} value={form.speaker} onChange={set('speaker')} placeholder="Nama, jabatan, instansi" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Mulai" required>{(p) => <Input {...p} type="datetime-local" value={form.startsAt} onChange={set('startsAt')} />}</Field>
          <Field label="Selesai">{(p) => <Input {...p} type="datetime-local" value={form.endsAt} onChange={set('endsAt')} />}</Field>
          <Field label="Mode" required>
            {(p) => (
              <Select {...p} value={form.mode} onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value as SeminarMode }))}>
                {Object.entries(seminarModeLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Kuota peserta" hint="Kosongkan bila tidak dibatasi.">
            {(p) => <Input {...p} type="number" min="1" value={form.quota} onChange={set('quota')} />}
          </Field>
        </div>
        {form.mode !== 'online' && (
          <Field label="Lokasi" hint="Wajib sebelum ditayangkan atau diajukan." required>{(p) => <Input {...p} value={form.location} onChange={set('location')} placeholder="Contoh: Aula Gedung A, Politeknik TEDC" />}</Field>
        )}
        {form.mode !== 'offline' && (
          <Field label="Tautan ruang daring" hint="Hanya ditunjukkan ke peserta setelah mendaftar. Wajib sebelum ditayangkan atau diajukan." required>
            {(p) => <Input {...p} type="url" value={form.meetingUrl} onChange={set('meetingUrl')} placeholder="https://" />}
          </Field>
        )}
        <Field label="Batas pendaftaran" hint="Kosongkan agar pendaftaran ditutup saat seminar dimulai.">
          {(p) => <Input {...p} type="datetime-local" value={form.registrationDeadline} onChange={set('registrationDeadline')} />}
        </Field>
        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
      </form>
    </Modal>
  );
}

export function RegistrantsModal({ base, seminar, onClose }: { base: SeminarApiBase; seminar: AdminSeminar | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['seminar-registrations', base, seminar?.id],
    queryFn: () => get<{ registrations: SeminarRegistration[] }>(`${base}/${seminar!.id}/registrations`),
    enabled: !!seminar,
  });
  const exporting = useMutation({ mutationFn: (s: AdminSeminar) => exportRegistrations(base, s) });
  const rows = query.data?.registrations ?? [];

  return (
    <Modal
      open={!!seminar}
      onClose={() => {
        exporting.reset();
        onClose();
      }}
      size="lg"
      title="Pendaftar seminar"
      description={seminar && `${seminar.title} · ${rows.length} pendaftar`}
      footer={
        rows.length > 0 && seminar ? (
          <Button variant="secondary" busy={exporting.isPending} onClick={() => exporting.mutate(seminar)}>Ekspor ke Excel</Button>
        ) : undefined
      }
    >
      {exporting.error && <div className="mb-3"><Notice tone="error">{(exporting.error as Error).message}</Notice></div>}
      {query.isPending ? (
        <Loading what="pendaftar" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <p className="text-body-sm text-steel">Belum ada pendaftar.</p>
      ) : (
        <TableWrap>
          <table className="data-table">
            <thead><tr><th>Nama</th><th>Kontak</th><th>Kategori</th><th>Instansi</th><th>Daftar</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="font-medium text-ink">{r.name}</th>
                  <td><span className="block">{r.email}</span><span className="block text-caption text-steel">{r.phone ?? ''}</span></td>
                  <td>{participantTypeLabel[r.participantType]}</td>
                  <td>{r.institution ?? '—'}</td>
                  <td className="whitespace-nowrap text-steel">{formatDateTime(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </Modal>
  );
}

/**
 * Konfirmasi dua langkah untuk aksi yang tidak bisa dibatalkan (batalkan seminar, tarik pengajuan).
 * Langkah pertama berupa ikon dengan keterangan; konfirmasinya tetap teks supaya jelas apa yang terjadi.
 */
export function ConfirmButton({
  label,
  confirmLabel,
  busy,
  onConfirm,
  tone = 'danger',
  icon,
}: {
  label: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  /** 'primary' untuk aksi yang tidak merusak, mis. memulihkan seminar. */
  tone?: 'danger' | 'primary';
  icon: IconName;
}) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <>
      <Button variant={tone} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
      <Button variant="ghost" onClick={() => setConfirming(false)}>Tidak</Button>
    </>
  ) : (
    <IconButton icon={icon} label={label} tone={tone === 'danger' ? 'danger' : 'neutral'} onClick={() => setConfirming(true)} />
  );
}
