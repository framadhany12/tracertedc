import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { IconButton } from '../../components/IconButton';
import { CooperationBadge } from '../../components/status';
import { Button, ButtonLink, Card, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Notice, PageHeader, Textarea } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { companyStatusLabel, cooperationTypeLabel, cooperationTypesText } from '../../lib/labels';
import type { CooperationMine, CooperationRequest, CooperationType, StudyProgramRef } from '../../lib/types';

const empty = { types: [] as CooperationType[], title: '', description: '', proposedStartDate: '', studyProgramIds: [] as string[] };

export function CooperationPage() {
  const query = useQuery({ queryKey: ['cooperation'], queryFn: () => get<CooperationMine>('/employer/cooperation') });
  const [formOpen, setFormOpen] = useState(false);

  if (query.isPending) return <Loading what="pengajuan kerja sama" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const { canSubmit, companyStatus, requests } = query.data;

  return (
    <>
      <PageHeader
        eyebrow="Perusahaan"
        title="Pengajuan kerja sama"
        actions={canSubmit && !formOpen ? <Button onClick={() => setFormOpen(true)}>Ajukan kerja sama</Button> : undefined}
      >
        Ajukan kerja sama magang, rekrutmen lulusan, penelitian, pelatihan, atau praktisi mengajar. Admin kampus meninjau dan menghubungi kontak korespondensi perusahaan Anda.
      </PageHeader>

      {!canSubmit && (
        <Notice tone="warn" title="Perusahaan belum terverifikasi" action={<ButtonLink to="/perusahaan" variant="secondary">Buka profil perusahaan</ButtonLink>}>
          Kerja sama bisa diajukan setelah admin kampus memverifikasi perusahaan Anda. Status sekarang: {companyStatusLabel[companyStatus]}.
        </Notice>
      )}

      {formOpen && <CooperationForm onDone={() => setFormOpen(false)} />}

      <section className="mt-8" aria-labelledby="riwayat-title">
        <h2 id="riwayat-title" className="text-h5">Riwayat pengajuan</h2>
        {requests.length ? (
          <ul className="mt-4 flex flex-col gap-4">
            {requests.map((r) => (
              <RequestItem key={r.id} request={r} />
            ))}
          </ul>
        ) : (
          <div className="mt-4">
            <EmptyState title="Belum ada pengajuan kerja sama">
              {canSubmit ? 'Pengajuan yang Anda kirim tampil di sini beserta statusnya.' : undefined}
            </EmptyState>
          </div>
        )}
      </section>
    </>
  );
}

function CooperationForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const [form, setForm] = useState(empty);
  const create = useMutation({
    mutationFn: () =>
      post<CooperationRequest>('/employer/cooperation', {
        types: form.types,
        title: form.title.trim(),
        description: form.description.trim(),
        proposedStartDate: form.proposedStartDate || undefined,
        studyProgramIds: form.studyProgramIds,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cooperation'] });
      setForm(empty);
      onDone();
    },
  });
  const set = (k: 'title' | 'description' | 'proposedStartDate') => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (id: string) =>
    setForm((f) => ({ ...f, studyProgramIds: f.studyProgramIds.includes(id) ? f.studyProgramIds.filter((x) => x !== id) : [...f.studyProgramIds, id] }));
  const toggleType = (t: CooperationType) =>
    setForm((f) => ({ ...f, types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  return (
    <Card className="mt-6">
      <form className="flex flex-col gap-5" onSubmit={onSubmit}>
        <h2 className="text-h5">Pengajuan baru</h2>
        <fieldset>
          <legend className="text-body-sm font-medium text-ink">
            Jenis kerja sama <span className="text-error" aria-hidden>*</span>
          </legend>
          <p className="mt-1 text-caption text-steel">Pilih satu atau lebih.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(Object.entries(cooperationTypeLabel) as [CooperationType, string][]).map(([v, l]) => (
              <Checkbox key={v} label={l} checked={form.types.includes(v)} onChange={() => toggleType(v)} />
            ))}
          </div>
          <p className="mt-2 text-caption text-steel" aria-live="polite">{form.types.length} jenis dipilih</p>
        </fieldset>
        <div className="sm:w-1/2">
          <Field label="Rencana mulai" hint="Opsional.">
            {(p) => <Input {...p} type="date" value={form.proposedStartDate} onChange={set('proposedStartDate')} />}
          </Field>
        </div>
        <Field label="Judul" required>
          {(p) => <Input {...p} value={form.title} onChange={set('title')} maxLength={200} placeholder="Contoh: Program magang teknik mesin semester ganjil" />}
        </Field>
        <Field label="Uraian rencana" hint="Tujuan, jumlah peserta, durasi, fasilitas, dan hal lain yang perlu diketahui kampus." required>
          {(p) => <Textarea {...p} value={form.description} onChange={set('description')} rows={5} maxLength={5000} />}
        </Field>
        <fieldset>
          <legend className="text-body-sm font-medium text-ink">Prodi terkait</legend>
          <p className="mt-1 text-caption text-steel">Opsional, boleh lebih dari satu.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {programs.data?.map((p) => (
              <Checkbox key={p.id} label={`${p.level} ${p.name}`} checked={form.studyProgramIds.includes(p.id)} onChange={() => toggle(p.id)} />
            ))}
          </div>
        </fieldset>
        {create.error && <Notice tone="error">{(create.error as Error).message}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" busy={create.isPending} disabled={!form.types.length}>Kirim pengajuan</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Batal</Button>
        </div>
      </form>
    </Card>
  );
}

function RequestItem({ request: r }: { request: CooperationRequest }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => post(`/employer/cooperation/${r.id}/cancel`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['cooperation'] }),
  });
  const open = r.status === 'submitted' || r.status === 'in_review';

  return (
    <li className="rounded-xl border border-hairline bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption text-steel">{cooperationTypesText(r.types)} · diajukan {formatDate(r.createdAt)} oleh {r.submittedBy.name}</p>
          <h3 className="mt-1 text-body-lg font-medium text-ink">{r.title}</h3>
        </div>
        <CooperationBadge status={r.status} />
      </div>
      <p className="mt-3 whitespace-pre-line text-body-sm text-charcoal">{r.description}</p>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-caption text-steel">
        {r.proposedStartDate && (
          <div><dt className="inline">Rencana mulai: </dt><dd className="inline text-ink">{formatDate(r.proposedStartDate)}</dd></div>
        )}
        {r.studyPrograms.length > 0 && (
          <div><dt className="inline">Prodi: </dt><dd className="inline text-ink">{r.studyPrograms.map((p) => `${p.studyProgram.level} ${p.studyProgram.name}`).join(', ')}</dd></div>
        )}
      </dl>
      {r.responseNote && (
        <div className="mt-3">
          <Notice tone={r.status === 'rejected' ? 'error' : r.status === 'accepted' ? 'success' : 'info'} title="Tanggapan kampus">
            {r.responseNote}
            {r.reviewedAt && <span className="mt-1 block text-caption text-steel">{formatDateTime(r.reviewedAt)}{r.reviewedBy ? ` · ${r.reviewedBy.name}` : ''}</span>}
          </Notice>
        </div>
      )}
      {open && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {confirming ? (
            <>
              <span className="text-body-sm text-charcoal">Batalkan pengajuan ini?</span>
              <Button variant="danger" busy={cancel.isPending} onClick={() => cancel.mutate()}>Ya, batalkan</Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>Tidak</Button>
            </>
          ) : (
            <IconButton icon="xCircle" label="Batalkan pengajuan" tone="danger" onClick={() => setConfirming(true)} />
          )}
        </div>
      )}
      {cancel.error && <div className="mt-3"><Notice tone="error">{(cancel.error as Error).message}</Notice></div>}
    </li>
  );
}
