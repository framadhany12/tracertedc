import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApplicationBadge, PortalLocked } from '../../components/status';
import { Button, ButtonLink, Card, EmptyState, ErrorState, Field, Input, Loading, Notice, PageHeader, Textarea } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { formatDate, formatDateTime, isoDate } from '../../lib/format';
import { applicationStatusLabel } from '../../lib/labels';
import type { AlumniApplication, Interview } from '../../lib/types';

export function ApplicationsPage() {
  const query = useQuery({ queryKey: ['applications'], queryFn: () => get<AlumniApplication[]>('/alumni/applications') });

  if (query.isPending) return <Loading what="lamaran" />;
  if (query.error instanceof ApiError && query.error.code === 'TRACER_NOT_COMPLETED') return <PortalLocked />;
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

  const withdraw = useMutation({ mutationFn: () => post(`/alumni/applications/${a.id}/withdraw`), onSuccess: refresh });
  const active = ['applied', 'reviewed', 'interview'].includes(a.status);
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

      {a.status === 'hired' && !a.careerEntries.length && <HiredPrompt application={a} onDone={refresh} />}
      {a.status === 'hired' && a.careerEntries.length > 0 && (
        <p className="mt-4 text-body-sm text-brand-deep">Sudah tercatat di riwayat karier Anda.</p>
      )}

      {active && (
        <div className="mt-5 border-t border-hairline-soft pt-4">
          {withdraw.error && <Notice tone="error">{(withdraw.error as Error).message}</Notice>}
          {confirmWithdraw ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <p className="text-body-sm text-charcoal">Tarik lamaran ini? Anda tidak bisa melamar posisi yang sama lagi.</p>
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

function InterviewBlock({ interview, onDone }: { interview: Interview; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const respond = useMutation({
    mutationFn: (action: 'confirm' | 'reschedule') => post(`/alumni/interviews/${interview.id}/${action}`, { note: note || undefined }),
    onSuccess: onDone,
  });
  const open = interview.status === 'proposed';

  return (
    <div className="mt-4 rounded-md bg-surface p-4">
      <p className="text-body-md font-medium text-ink">Wawancara {formatDateTime(interview.scheduledAt)}</p>
      <p className="mt-1 text-body-sm text-charcoal">
        {interview.mode === 'online' ? 'Daring' : 'Tatap muka'} · {interview.durationMinutes} menit
        {interview.location && ` · ${interview.location}`}
      </p>
      {interview.notes && <p className="mt-2 whitespace-pre-line text-body-sm text-charcoal">{interview.notes}</p>}
      {interview.status === 'confirmed' && <p className="mt-3 text-body-sm font-medium text-brand-deep">Anda sudah mengonfirmasi jadwal ini.</p>}
      {interview.status === 'reschedule_requested' && (
        <p className="mt-3 text-body-sm text-charcoal">Anda meminta jadwal ulang: {interview.alumniResponseNote}</p>
      )}
      {respond.error && (
        <div className="mt-3">
          <Notice tone="error">{(respond.error as Error).message}</Notice>
        </div>
      )}
      {open && !asking && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button busy={respond.isPending} onClick={() => respond.mutate('confirm')}>
            Konfirmasi hadir
          </Button>
          <Button variant="secondary" onClick={() => setAsking(true)}>
            Minta jadwal lain
          </Button>
        </div>
      )}
      {open && asking && (
        <div className="mt-4 flex flex-col gap-3">
          <Field label="Waktu yang Anda usulkan" required>
            {(p) => <Textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: Kamis atau Jumat setelah pukul 13.00" rows={2} />}
          </Field>
          <div className="flex gap-2">
            <Button busy={respond.isPending} disabled={!note.trim()} onClick={() => respond.mutate('reschedule')}>
              Kirim usulan
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Batal
            </Button>
          </div>
        </div>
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
