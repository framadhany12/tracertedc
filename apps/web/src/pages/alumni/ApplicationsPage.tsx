import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApplicationBadge, isPortalLocked, PortalLocked } from '../../components/status';
import { Button, ButtonLink, Card, EmptyState, ErrorState, Field, Input, Loading, Notice, PageHeader, Textarea } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate, formatDateTime, isoDate } from '../../lib/format';
import { applicationStatusLabel } from '../../lib/labels';
import type { AlumniApplication, Interview } from '../../lib/types';

export function ApplicationsPage() {
  const query = useQuery({ queryKey: ['applications'], queryFn: () => get<AlumniApplication[]>('/alumni/applications') });

  if (query.isPending) return <Loading what="lamaran" />;
  if (isPortalLocked(query.error)) return <PortalLocked />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  return (
    <div>
      <PageHeader eyebrow="Job portal" title="Lamaran saya" />
      {!query.data.length ? (
        <EmptyState title="Anda belum melamar" action={<ButtonLink to="/lowongan">Cari lowongan</ButtonLink>}>
          Lamaran yang Anda kirim muncul di sini beserta tahap seleksinya.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {query.data.map((a) => (
            <ApplicationCard key={a.id} application={a} />
          ))}
        </div>
      )}
    </div>
  );
}

function ApplicationCard({ application: a }: { application: AlumniApplication }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['applications'] });
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const withdraw = useMutation({
    mutationFn: () => post(`/alumni/applications/${a.id}/withdraw`),
    onSuccess: () => {
      setConfirmWithdraw(false);
      refresh();
    },
  });
  const [confirmReactivate, setConfirmReactivate] = useState(false);
  const reactivate = useMutation({
    mutationFn: () => post(`/alumni/applications/${a.id}/reactivate`, {}),
    onSuccess: () => {
      setConfirmReactivate(false);
      refresh();
    },
  });
  // Setelah dijadwalkan wawancara lamaran tidak bisa ditarik; alumni menjawab lanjut / tidak lanjut wawancara.
  const active = ['applied', 'reviewed'].includes(a.status);
  const interview = a.interviews[0];

  return (
    <Card>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-h5">{a.jobPosting.title}</h2>
          <p className="text-body-sm text-steel">
            {a.jobPosting.company.name} · dikirim {formatDate(a.createdAt)}
          </p>
        </div>
        <ApplicationBadge status={a.status} />
      </div>

      <ol className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-caption text-steel" aria-label="Riwayat status">
        {a.histories.map((h, i) => (
          <li key={i}>
            {applicationStatusLabel[h.toStatus]} · {formatDate(h.createdAt)}
          </li>
        ))}
      </ol>

      {a.status === 'rejected' && a.rejectionReason && (
        <p className="mt-4 text-body-sm text-charcoal">Catatan perusahaan: {a.rejectionReason}</p>
      )}

      {a.status === 'interview' && interview && <InterviewBlock interview={interview} onDone={refresh} />}

      {a.status === 'hired' && (
        <div className="mt-4 rounded-md border border-success/30 bg-success-soft p-4" role="status">
          <p className="text-body-md font-semibold text-ink">Selamat, Anda diterima!</p>
          <p className="mt-1 text-body-sm text-charcoal">
            {a.jobPosting.company.name} menerima Anda sebagai {a.jobPosting.title}. Sukses untuk langkah karier Anda berikutnya.
          </p>
        </div>
      )}
      {a.status === 'hired' && !a.careerEntries.length && <HiredPrompt application={a} onDone={refresh} />}
      {a.status === 'hired' && a.careerEntries.length > 0 && (
        <p className="mt-4 text-body-sm text-success">Sudah tercatat di riwayat karier Anda.</p>
      )}

      {a.status === 'withdrawn' && (
        <div className="mt-5 border-t border-hairline-soft pt-4">
          {reactivate.error && <div className="mb-3"><Notice tone="error">{(reactivate.error as Error).message}</Notice></div>}
          {a.reactivationsLeft > 0 && a.jobOpen ? (
            confirmReactivate ? (
              <div className="flex flex-col gap-3">
                <Notice tone="warn" title="Kesempatan hanya 1 kali">
                  Lamaran dikirim ulang dengan CV utama Anda saat ini dan seleksi dimulai dari awal. Jika nanti Anda menariknya lagi, lamaran ini <strong>tidak bisa diaktifkan kembali</strong> kecuali perusahaan mengundang Anda.
                </Notice>
                <div className="flex gap-2">
                  <Button busy={reactivate.isPending} onClick={() => reactivate.mutate()}>Ya, aktifkan kembali</Button>
                  <Button variant="ghost" onClick={() => setConfirmReactivate(false)}>Batal</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-body-sm text-charcoal">Anda menarik lamaran ini. Masih ada 1 kali kesempatan untuk mengaktifkannya kembali.</p>
                <Button variant="secondary" onClick={() => { reactivate.reset(); setConfirmReactivate(true); }}>Aktifkan kembali lamaran</Button>
              </div>
            )
          ) : (
            <p className="text-body-sm text-steel">
              {a.reactivationsLeft > 0
                ? 'Lowongan sudah ditutup, jadi lamaran ini tidak bisa diaktifkan kembali.'
                : 'Kesempatan mengaktifkan kembali sudah terpakai. Anda bisa melamar lagi bila perusahaan mengundang Anda (lihat menu Undangan perusahaan).'}
            </p>
          )}
        </div>
      )}

      {active && (
        <div className="mt-5 border-t border-hairline-soft pt-4">
          {withdraw.error && <Notice tone="error">{(withdraw.error as Error).message}</Notice>}
          {confirmWithdraw ? (
            <div className="flex flex-col gap-3">
              {a.reactivationsLeft > 0 ? (
                <Notice tone="warn" title="Tarik lamaran ini?">
                  Proses seleksi berhenti dan perusahaan diberi tahu. Anda punya <strong>1 kali kesempatan</strong> mengaktifkan kembali lamaran ini selama lowongan masih dibuka; setelah itu lamaran hanya bisa dibuka lagi bila perusahaan mengundang Anda.
                </Notice>
              ) : (
                <Notice tone="warn" title="Ini penarikan terakhir">
                  Kesempatan mengaktifkan kembali lamaran ini sudah Anda pakai. Jika ditarik sekarang, Anda <strong>tidak bisa melamar posisi ini lagi</strong> kecuali perusahaan mengundang Anda.
                </Notice>
              )}
              <div className="flex gap-2">
                <Button variant="danger" busy={withdraw.isPending} onClick={() => withdraw.mutate()}>
                  Tarik lamaran
                </Button>
                <Button variant="ghost" onClick={() => setConfirmWithdraw(false)}>
                  Batal
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmWithdraw(true)}>
              Tarik lamaran
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

type Answer = 'confirm' | 'reschedule' | 'decline';

function InterviewBlock({ interview, onDone }: { interview: Interview; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<Answer | null>(null);
  const respond = useMutation({
    mutationFn: (action: Answer) => post(`/alumni/interviews/${interview.id}/${action}`, { note: note.trim() || undefined }),
    onSuccess: () => {
      setMode(null);
      setNote('');
      onDone();
    },
  });
  const waiting = interview.status === 'proposed';
  // Setelah mengonfirmasi, alumni masih bisa menyatakan tidak melanjutkan (mis. sudah diterima di tempat lain).
  const canDecline = ['proposed', 'reschedule_requested', 'confirmed'].includes(interview.status);
  const open = (m: Answer) => {
    respond.reset();
    setNote('');
    setMode(m);
  };
  const form = {
    confirm: { label: 'Catatan untuk perusahaan (opsional)', placeholder: 'Contoh: Saya akan hadir tepat waktu.', submit: 'Kirim jawaban: lanjut', valid: true },
    reschedule: { label: 'Waktu yang Anda usulkan', placeholder: 'Contoh: Kamis atau Jumat setelah pukul 13.00', submit: 'Kirim usulan', valid: !!note.trim() },
    decline: { label: 'Alasan tidak melanjutkan', placeholder: 'Contoh: Saya sudah menerima tawaran kerja di tempat lain.', submit: 'Kirim jawaban: tidak lanjut', valid: note.trim().length >= 5 },
  };

  return (
    <div className="mt-4 rounded-md bg-surface p-4">
      <p className="text-body-md font-medium text-ink">Wawancara {formatDateTime(interview.scheduledAt)}</p>
      <p className="mt-1 text-body-sm text-charcoal">
        {interview.mode === 'online' ? 'Daring' : 'Tatap muka'} · {interview.durationMinutes} menit
        {interview.location && ` · ${interview.location}`}
      </p>
      {interview.notes && <p className="mt-2 whitespace-pre-line text-body-sm text-charcoal">{interview.notes}</p>}
      {interview.status === 'confirmed' && (
        <p className="mt-3 text-body-sm font-medium text-success">
          Anda menjawab akan melanjutkan wawancara.{interview.alumniResponseNote && <span className="font-normal text-charcoal"> Catatan: {interview.alumniResponseNote}</span>}
        </p>
      )}
      {interview.status === 'reschedule_requested' && (
        <p className="mt-3 text-body-sm text-charcoal">Anda meminta jadwal ulang: {interview.alumniResponseNote}. Menunggu jadwal baru dari perusahaan.</p>
      )}
      {interview.status === 'declined' && (
        <div className="mt-3">
          <Notice tone="warn" title="Anda tidak melanjutkan wawancara">
            Alasan: {interview.alumniResponseNote}. Perusahaan sudah diberi tahu dan akan menutup proses lamaran ini.
          </Notice>
        </div>
      )}
      {respond.error && (
        <div className="mt-3">
          <Notice tone="error">{(respond.error as Error).message}</Notice>
        </div>
      )}

      {!mode && (waiting || canDecline) && (
        <div className="mt-4 flex flex-col gap-2">
          {waiting && <p className="text-body-sm font-medium text-ink">Apakah Anda akan melanjutkan wawancara ini?</p>}
          <div className="flex flex-wrap gap-2">
            {waiting && <Button onClick={() => open('confirm')}>Ya, lanjutkan wawancara</Button>}
            {waiting && (
              <Button variant="secondary" onClick={() => open('reschedule')}>
                Minta jadwal lain
              </Button>
            )}
            {canDecline && (
              <Button variant="ghost" onClick={() => open('decline')}>
                Tidak melanjutkan
              </Button>
            )}
          </div>
          <p className="text-caption text-steel">Lamaran yang sudah dijadwalkan wawancara tidak bisa ditarik. Sampaikan jawaban Anda di sini.</p>
        </div>
      )}

      {mode && (
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (form[mode].valid) respond.mutate(mode);
          }}
        >
          {mode === 'decline' && (
            <Notice tone="warn" title="Jawaban ini tidak bisa dibatalkan">
              Perusahaan akan menerima alasan Anda dan biasanya menutup lamaran ini. Anda tidak bisa mengaktifkannya kembali sendiri.
            </Notice>
          )}
          <Field label={form[mode].label} required={mode !== 'confirm'} hint={mode === 'decline' ? 'Minimal 5 karakter.' : undefined}>
            {(p) => <Textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} placeholder={form[mode].placeholder} rows={2} maxLength={500} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant={mode === 'decline' ? 'danger' : 'primary'} busy={respond.isPending} disabled={!form[mode].valid}>
              {form[mode].submit}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode(null)}>
              Batal
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function HiredPrompt({ application, onDone }: { application: AlumniApplication; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [startDate, setStartDate] = useState(isoDate(new Date()));
  const confirm = useMutation({
    mutationFn: () => post(`/alumni/applications/${application.id}/confirm-hired`, { startDate }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['career'] });
      onDone();
    },
  });
  return (
    <div className="mt-4 rounded-md bg-brand-soft p-4">
      <p className="text-body-md font-medium text-ink">Tambahkan pekerjaan ini ke riwayat karier?</p>
      <p className="mt-1 text-body-sm text-charcoal">
        {application.jobPosting.title} di {application.jobPosting.company.name}. Data ini dipakai kampus untuk laporan lulusan.
      </p>
      <form
        className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          confirm.mutate();
        }}
      >
        <Field label="Tanggal mulai bekerja" required>
          {(p) => <Input {...p} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
        </Field>
        <Button type="submit" busy={confirm.isPending} disabled={!startDate}>
          Tambahkan ke riwayat
        </Button>
      </form>
      {confirm.error && (
        <div className="mt-3">
          <Notice tone="error">{(confirm.error as Error).message}</Notice>
        </div>
      )}
    </div>
  );
}
