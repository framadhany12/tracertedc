import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APPLICATION_TRANSITIONS, ApplicationStatus } from '@tracer/shared';
import { FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AchievementList } from '../../components/AchievementList';
import { ApplicationBadge } from '../../components/status';
import { Badge, Button, ButtonLink, Card, ErrorState, Field, Input, Loading, Meta, Mono, Notice, PageHeader, Select, Textarea } from '../../components/ui';
import { get, openSigned, post } from '../../lib/api';
import { waNumber, whatsappLink } from '../../lib/whatsapp';
import { formatDate, formatDateTime } from '../../lib/format';
import { activityLabel, applicationStatusLabel } from '../../lib/labels';
import type { ApplicationDetail } from '../../lib/types';

const actionLabel: Partial<Record<ApplicationStatus, string>> = {
  reviewed: 'Tandai ditinjau',
  interview: 'Undang wawancara',
  hired: 'Terima pelamar',
  rejected: 'Tidak dilanjutkan',
};

export function ApplicationDetailPage() {
  const { id } = useParams();
  const query = useQuery({ queryKey: ['application', id], queryFn: () => get<ApplicationDetail>(`/employer/applications/${id}`) });

  if (query.isPending) return <Loading what="lamaran" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const a = query.data;
  const al = a.alumni;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,720px)_340px]">
      <div className="min-w-0">
        <Link to={`/rekrutmen/lowongan/${a.jobPosting.id}`} className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">
          Pelamar {a.jobPosting.title}
        </Link>
        <PageHeader eyebrow={`${al.studyProgram.level} ${al.studyProgram.name} · lulus ${al.graduationYear}`} title={al.name} actions={<ApplicationBadge status={a.status} />}>
          {al.headline}
        </PageHeader>

        {!a.meetsRequirements && (
          <div className="mb-6">
            <Notice tone="warn">Prodi atau IPK pelamar tidak memenuhi kualifikasi yang Anda tetapkan saat ia melamar.</Notice>
          </div>
        )}

        <Meta
          items={[
            ['NIM', <Mono key="nim">{al.nim}</Mono>],
            ['IPK', al.gpa ? Number(al.gpa).toFixed(2) : ''],
            ['Email', al.email ? <a className="underline underline-offset-4" href={`mailto:${al.email}`}>{al.email}</a> : ''],
            ['Nomor HP', al.phone],
            ['Domisili', [al.city, al.province].filter(Boolean).join(', ')],
            ['Keahlian', al.skills.map((s) => s.skill.name).join(', ')],
          ]}
        />

        <div className="mt-6 flex flex-wrap gap-2">
          {a.cvDocument && (
            <Button variant="secondary" onClick={() => openSigned(`/employer/applications/${a.id}/cv-url`)}>
              Unduh CV ({a.cvDocument.title})
            </Button>
          )}
          {a.conversation && (
            <ButtonLink to={`/pesan/${a.conversation.id}`} variant="secondary">
              Buka percakapan
            </ButtonLink>
          )}
          {waNumber(al.phone) && (
            // Chat langsung dari WhatsApp perusahaan sendiri (wa.me); pesan pembuka bisa diubah sebelum dikirim.
            <a
              href={whatsappLink(al.phone!, `Halo ${al.name}, kami dari tim rekrutmen terkait lamaran Anda untuk lowongan ${a.jobPosting.title}.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-control bg-canvas px-4 text-body-sm font-medium text-ink hover:bg-surface"
            >
              Hubungi via WhatsApp<span className="sr-only"> (membuka tab baru)</span>
            </a>
          )}
        </div>

        {al.summary && (
          <>
            <h2 className="mt-10 text-h5">Ringkasan</h2>
            <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{al.summary}</p>
          </>
        )}
        {a.coverLetter && (
          <>
            <h2 className="mt-8 text-h5">Surat lamaran</h2>
            <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{a.coverLetter}</p>
          </>
        )}

        <h2 className="mt-8 text-h5">Riwayat karier</h2>
        {al.careerEntries.length ? (
          <ul className="mt-3 flex flex-col gap-3">
            {al.careerEntries.map((e) => (
              <li key={e.id} className="text-body-sm">
                <p className="font-medium text-ink">
                  {e.position ? `${e.position} · ` : ''}
                  {e.organizationName ?? activityLabel[e.activityType]}
                </p>
                <p className="text-steel">
                  {formatDate(e.startDate)} – {e.endDate ? formatDate(e.endDate) : 'sekarang'}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-body-sm text-steel">Pelamar belum mencatat riwayat karier.</p>
        )}

        <h2 className="mt-8 text-h5">Sertifikasi, pelatihan, seminar & organisasi</h2>
        <div className="mt-3">
          <AchievementList items={al.certifications} />
        </div>

        <h2 className="mt-8 text-h5">Riwayat status</h2>
        <ol className="mt-3 flex flex-col gap-2 text-body-sm">
          {a.histories.map((h) => (
            <li key={h.id}>
              <span className="text-ink">{applicationStatusLabel[h.toStatus]}</span>
              <span className="text-steel"> · {formatDateTime(h.createdAt)}</span>
              {h.note && <span className="block text-charcoal">{h.note}</span>}
            </li>
          ))}
        </ol>
      </div>

      <aside className="flex flex-col gap-6 lg:sticky lg:top-20 lg:self-start">
        {a.interviews[0] && (
          <Card>
            <h2 className="text-h5">Wawancara</h2>
            <p className="mt-2 text-body-sm text-ink">{formatDateTime(a.interviews[0].scheduledAt)}</p>
            <p className="text-body-sm text-steel">
              {a.interviews[0].mode === 'online' ? 'Daring' : 'Tatap muka'} · {a.interviews[0].location}
            </p>
            <div className="mt-2">
              {a.interviews[0].status === 'confirmed' && <Badge tone="success">Dikonfirmasi pelamar</Badge>}
              {a.interviews[0].status === 'proposed' && <Badge tone="neutral">Menunggu konfirmasi</Badge>}
              {a.interviews[0].status === 'reschedule_requested' && (
                <>
                  <Badge tone="warn">Minta jadwal ulang</Badge>
                  <p className="mt-2 text-body-sm text-charcoal">{a.interviews[0].alumniResponseNote}</p>
                </>
              )}
              {a.interviews[0].status === 'confirmed' && a.interviews[0].alumniResponseNote && (
                <p className="mt-2 text-body-sm text-charcoal">Catatan pelamar: {a.interviews[0].alumniResponseNote}</p>
              )}
              {a.interviews[0].status === 'declined' && (
                <>
                  <Badge tone="error">Pelamar tidak melanjutkan</Badge>
                  <p className="mt-2 text-body-sm text-charcoal">Alasan: {a.interviews[0].alumniResponseNote}</p>
                  {a.status === 'interview' && <p className="mt-2 text-caption text-steel">Tutup proses ini dengan keputusan "Tidak dilanjutkan".</p>}
                </>
              )}
            </div>
          </Card>
        )}
        <StatusPanel application={a} />
        {a.internalNotes && (
          <Card>
            <p className="eyebrow pb-2">Catatan internal</p>
            <p className="whitespace-pre-line text-body-sm text-charcoal">{a.internalNotes}</p>
          </Card>
        )}
      </aside>
    </div>
  );
}

function StatusPanel({ application: a }: { application: ApplicationDetail }) {
  const queryClient = useQueryClient();
  const next = APPLICATION_TRANSITIONS[a.status].filter((s) => s !== 'withdrawn' && s !== 'applied');
  const [target, setTarget] = useState<ApplicationStatus | null>(null);
  const [form, setForm] = useState({ note: '', rejectionReason: '', internalNotes: '', scheduledAt: '', durationMinutes: '60', mode: 'online', location: '', notes: '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const change = useMutation({
    mutationFn: () =>
      post(`/employer/applications/${a.id}/status`, {
        status: target,
        note: form.note || undefined,
        rejectionReason: target === 'rejected' ? form.rejectionReason || undefined : undefined,
        internalNotes: form.internalNotes || undefined,
        interview:
          target === 'interview'
            ? {
                scheduledAt: new Date(form.scheduledAt).toISOString(),
                durationMinutes: Number(form.durationMinutes),
                mode: form.mode,
                location: form.location || undefined,
                notes: form.notes || undefined,
              }
            : undefined,
      }),
    onSuccess: () => {
      setTarget(null);
      queryClient.invalidateQueries({ queryKey: ['application', a.id] });
      queryClient.invalidateQueries({ queryKey: ['applicants', a.jobPosting.id] });
      queryClient.invalidateQueries({ queryKey: ['employer-jobs'] });
    },
  });

  if (!next.length) {
    return (
      <Card>
        <h2 className="text-h5">Keputusan final</h2>
        <p className="mt-2 text-body-sm text-steel">Lamaran berstatus {applicationStatusLabel[a.status].toLowerCase()} dan tidak bisa diubah lagi.</p>
      </Card>
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    change.mutate();
  }

  const interviewInvalid = target === 'interview' && (!form.scheduledAt || (form.mode === 'offline' && !form.location.trim()));

  return (
    <Card>
      <h2 className="text-h5">Langkah berikutnya</h2>
      {!target ? (
        <div className="mt-4 flex flex-col gap-2">
          {next.map((s) => (
            <Button key={s} variant={s === 'rejected' ? 'danger' : s === 'hired' ? 'primary' : 'secondary'} onClick={() => setTarget(s)}>
              {actionLabel[s]}
            </Button>
          ))}
        </div>
      ) : (
        <form className="mt-4 flex flex-col gap-4" onSubmit={onSubmit}>
          <p className="text-body-sm font-medium text-ink">{actionLabel[target]}</p>
          {target === 'interview' && (
            <>
              <Field label="Waktu wawancara" required>
                {(p) => <Input {...p} type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')} />}
              </Field>
              <Field label="Durasi (menit)">
                {(p) => <Input {...p} type="number" min="15" max="480" value={form.durationMinutes} onChange={set('durationMinutes')} />}
              </Field>
              <Field label="Mode">
                {(p) => (
                  <Select {...p} value={form.mode} onChange={set('mode')}>
                    <option value="online">Daring</option>
                    <option value="offline">Tatap muka</option>
                  </Select>
                )}
              </Field>
              <Field label={form.mode === 'online' ? 'Tautan meeting' : 'Alamat'} required={form.mode === 'offline'}>
                {(p) => <Input {...p} value={form.location} onChange={set('location')} />}
              </Field>
              <Field label="Pesan untuk pelamar">
                {(p) => <Textarea {...p} value={form.notes} onChange={set('notes')} rows={3} />}
              </Field>
            </>
          )}
          {target === 'rejected' && (
            <Field label="Alasan untuk pelamar" hint="Opsional. Terlihat oleh pelamar.">
              {(p) => <Textarea {...p} value={form.rejectionReason} onChange={set('rejectionReason')} rows={2} maxLength={500} />}
            </Field>
          )}
          <Field label="Catatan internal" hint="Hanya terlihat oleh tim perusahaan Anda.">
            {(p) => <Textarea {...p} value={form.internalNotes} onChange={set('internalNotes')} rows={2} />}
          </Field>
          {(target === 'hired' || target === 'rejected') && (
            <p className="text-body-sm text-charcoal">Keputusan ini final dan pelamar langsung mendapat notifikasi.</p>
          )}
          {change.error && <Notice tone="error">{(change.error as Error).message}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" variant={target === 'rejected' ? 'danger' : 'primary'} busy={change.isPending} disabled={interviewInvalid}>
              {target === 'interview' ? 'Kirim undangan' : 'Simpan keputusan'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setTarget(null)}>
              Batal
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
