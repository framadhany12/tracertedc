import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RevisionHistory } from '../../components/tracer/RevisionHistory';
import { Badge, Button, ButtonLink, Card, cx, EmptyState, ErrorState, Loading, Notice, PageHeader } from '../../components/ui';
import { ApiError, get, post, put } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, formatDateTime, formatTime } from '../../lib/format';
import type { AnswerValue, Question, TracerCurrent, TracerRevision } from '../../lib/types';
import { QuestionInput } from './QuestionInput';
import { Answers, sectionProgress, visibleQuestions } from './tracerLogic';

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: string } | { kind: 'error'; message: string };

const AUTOSAVE_MS = 800;

export function TracerPage() {
  const query = useQuery({ queryKey: ['tracer'], queryFn: () => get<TracerCurrent>('/alumni/tracer/current') });

  if (query.isPending) return <Loading what="kuesioner" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const data = query.data;
  if (!data.period || !data.questionnaire || !data.response) {
    return (
      <>
        <PageHeader eyebrow="Tracer study" title="Belum ada kuesioner untuk angkatan Anda" />
        <EmptyState
          title="Tidak ada periode tracer yang sedang dibuka"
          action={data.portalOpen ? <ButtonLink to="/lowongan">Lihat lowongan</ButtonLink> : undefined}
        >
          Kampus akan mengirim pemberitahuan lewat email dan notifikasi aplikasi saat periode untuk angkatan Anda dibuka.
        </EmptyState>
      </>
    );
  }
  // Mulai/selesai memperbarui = formulir baru (sumber jawaban berganti antara terkirim dan draf).
  return <TracerForm key={`${data.response.id}-${data.response.revising}`} data={data} />;
}

function TracerForm({ data }: { data: TracerCurrent }) {
  const { reload } = useAuth();
  const queryClient = useQueryClient();
  const response = data.response!;
  const sections = data.questionnaire!.sections;

  const [answers, setAnswers] = useState<Answers>(() => {
    const m: Answers = new Map();
    data.prefill.forEach((a) => m.set(a.questionId, a.value));
    data.answers.forEach((a) => m.set(a.questionId, a.value));
    return m;
  });
  // Jawaban prefill dari riwayat karier ikut tersimpan bersama perubahan pertama alumni.
  const dirty = useRef(new Set<string>(data.prefill.map((p) => p.questionId)));
  const timer = useRef<number>();
  const [save, setSave] = useState<SaveState>(response.lastSavedAt ? { kind: 'saved', at: response.lastSavedAt } : { kind: 'idle' });
  const [current, setCurrent] = useState(0);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(response.status === 'selesai' && !response.revising);
  const revising = response.revising;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const writable = response.writable && !done;
  const visible = useMemo(() => visibleQuestions(sections, answers), [sections, answers]);
  const shownSections = sections.filter((s) => s.questions.some((q) => visible.has(q.id)));
  const section = shownSections[Math.min(current, shownSections.length - 1)];
  const progress = shownSections.map((s) => sectionProgress(s, visible, answers));
  const totalRequired = progress.reduce((n, p) => n + p.required, 0);
  const totalAnswered = progress.reduce((n, p) => n + p.answered, 0);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current.size) return true;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSave({ kind: 'saving' });
    try {
      const res = await put<{ lastSavedAt: string }>(`/alumni/tracer/${response.id}/answers`, {
        answers: ids.map((questionId) => ({ questionId, value: answersRef.current.get(questionId) ?? null })),
      });
      setSave({ kind: 'saved', at: res.lastSavedAt });
      return true;
    } catch (e) {
      ids.forEach((id) => dirty.current.add(id));
      setSave({ kind: 'error', message: e instanceof Error ? e.message : 'Gagal menyimpan.' });
      return false;
    }
  }, [response.id]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function change(questionId: string, value: AnswerValue) {
    setAnswers((prev) => new Map(prev).set(questionId, value));
    dirty.current.add(questionId);
    setMissing((m) => {
      if (!m.has(questionId)) return m;
      const next = new Set(m);
      next.delete(questionId);
      return next;
    });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, AUTOSAVE_MS);
  }

  async function go(index: number) {
    await flush();
    setCurrent(index);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  async function submit() {
    setSubmitError(null);
    setSubmitting(true);
    try {
      if (!(await flush())) throw new Error('Jawaban terakhir belum tersimpan. Periksa koneksi lalu kirim lagi.');
      await post(`/alumni/tracer/${response.id}/submit`);
      setDone(true);
      await reload();
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['tracer'] });
      queryClient.invalidateQueries({ queryKey: ['tracer-revisions', response.id] });
      queryClient.invalidateQueries({ queryKey: ['alumni-access'] });
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.meta?.missing)) {
        const list = e.meta!.missing as { questionId: string; sectionId: string }[];
        setMissing(new Set(list.map((m) => m.questionId)));
        const target = shownSections.findIndex((s) => s.id === list[0]?.sectionId);
        if (target >= 0) setCurrent(target);
        setSubmitError(e.message);
      } else {
        setSubmitError(e instanceof Error ? e.message : 'Kuesioner gagal dikirim.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (done) return <TracerDone data={data} />;

  const isLast = current >= shownSections.length - 1;
  const sectionIndexLabel = `Bagian ${current + 1} dari ${shownSections.length}`;

  const regionAnswer = (questions: Question[], level: 'province') => {
    const q = questions.find((x) => x.validation?.region === level);
    const v = q ? answers.get(q.id) : null;
    return typeof v === 'string' ? v : null;
  };

  return (
    <div className="grid gap-8 xl:grid-cols-[220px_minmax(0,720px)_200px]">
      {/* Kiri: daftar bagian */}
      <nav aria-label="Bagian kuesioner" className="hidden xl:block">
        <p className="eyebrow pb-2">{data.questionnaire!.title}</p>
        <ol className="flex flex-col gap-0.5">
          {shownSections.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => go(i)}
                aria-current={i === current ? 'step' : undefined}
                className={cx(
                  'flex min-h-9 w-full items-center justify-between gap-2 rounded-sm px-3 text-left text-body-sm',
                  i === current ? 'bg-surface font-medium text-ink' : 'text-steel hover:text-ink',
                )}
              >
                <span>{s.title}</span>
                {progress[i].complete ? (
                  <span className="text-caption font-semibold text-success">Lengkap</span>
                ) : (
                  <span className="text-caption text-steel">
                    {progress[i].answered}/{progress[i].required}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {/* Tengah: pertanyaan */}
      <div className="min-w-0">
        <p className="eyebrow mb-2">
          {data.period!.name} · {sectionIndexLabel}
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="text-h4 outline-none sm:text-h3">
          {section.title}
        </h1>
        {section.description && <p className="mt-2 text-body-md text-steel">{section.description}</p>}

        {!writable && (
          <div className="mt-6">
            <Notice tone="warn" title="Periode tracer sudah ditutup">
              Jawaban Anda tersimpan, tetapi tidak bisa diubah atau dikirim lagi. Hubungi admin tracer kampus bila perlu perpanjangan.
            </Notice>
          </div>
        )}
        {revising && (
          <div className="mt-6">
            <Notice
              tone="info"
              title={`Memperbarui jawaban (pengisian ke-${response.revisionCount + 1})`}
              action={<CancelRevision responseId={response.id} />}
            >
              Ubah jawaban yang sudah tidak sesuai, lalu kirim di bagian terakhir. Jawaban yang sudah terkirim tetap tersimpan sebagai riwayat dan tidak berubah.
            </Notice>
          </div>
        )}
        {response.reopenedAt && writable && (
          <div className="mt-6">
            <Notice tone="info" title="Dibuka ulang untuk koreksi">
              {response.reopenReason}
            </Notice>
          </div>
        )}
        {data.prefill.length > 0 && current === 0 && writable && (
          <div className="mt-6">
            <Notice tone="info">Beberapa jawaban sudah terisi dari riwayat karier Anda. Periksa lalu ubah bila sudah tidak sesuai.</Notice>
          </div>
        )}

        <div className="mt-8 flex flex-col gap-8">
          {section.questions
            .filter((q) => visible.has(q.id))
            .map((q) => (
              <div key={q.id} className="border-b border-hairline-soft pb-8 last:border-0">
                <QuestionInput
                  question={q}
                  value={answers.get(q.id)}
                  regionParent={q.validation?.region === 'regency' ? regionAnswer(section.questions, 'province') : undefined}
                  onChange={(v) => {
                    change(q.id, v);
                    // Provinsi berganti: kota/kabupaten lama di bagian ini tidak berlaku lagi.
                    const regency = q.validation?.region === 'province' && section.questions.find((x) => x.validation?.region === 'regency');
                    if (regency && answers.get(regency.id)) change(regency.id, null);
                  }}
                  disabled={!writable}
                  missing={missing.has(q.id)}
                />
              </div>
            ))}
        </div>

        {submitError && (
          <div className="mt-6">
            <Notice tone="error">{submitError}</Notice>
          </div>
        )}

        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button variant="secondary" disabled={current === 0} onClick={() => go(current - 1)}>
            Bagian sebelumnya
          </Button>
          {isLast ? (
            <Button variant="accent" busy={submitting} disabled={!writable} onClick={submit}>
              {submitting ? 'Mengirim…' : revising ? 'Kirim pembaruan' : 'Kirim kuesioner'}
            </Button>
          ) : (
            <Button onClick={() => go(current + 1)}>Bagian berikutnya</Button>
          )}
        </div>
        <p className="mt-4 text-body-sm text-steel xl:hidden">
          <SaveLabel state={save} retry={flush} /> · {totalAnswered} dari {totalRequired} pertanyaan wajib terjawab
        </p>
      </div>

      {/* Kanan: status simpan & tenggat */}
      <aside className="hidden xl:block" aria-label="Status pengisian">
        <p className="eyebrow pb-2">Status</p>
        <div className="flex flex-col gap-4 text-body-sm">
          <div aria-live="polite">
            <SaveLabel state={save} retry={flush} />
          </div>
          <div>
            <p className="text-ink">
              {totalAnswered} dari {totalRequired}
            </p>
            <p className="text-steel">pertanyaan wajib terjawab</p>
          </div>
          <div>
            <p className="text-ink">{formatDate(data.period!.endsAt)}</p>
            <p className="text-steel">batas pengisian</p>
          </div>
          {data.period!.isMandatory && <Badge tone="warn">Wajib untuk membuka job portal</Badge>}
        </div>
      </aside>
    </div>
  );
}

/** Layar setelah kuesioner terkirim: status akses, tombol perbarui jawaban, dan riwayat pengisian. */
function TracerDone({ data }: { data: TracerCurrent }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const response = data.response!;
  const history = useQuery({
    queryKey: ['tracer-revisions', response.id],
    queryFn: () => get<TracerRevision[]>(`/alumni/tracer/${response.id}/revisions`),
  });
  const start = useMutation({
    mutationFn: () => post(`/alumni/tracer/${response.id}/revision`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tracer'] });
      window.scrollTo({ top: 0 });
    },
  });
  const lastSent = response.lastRevisedAt ?? response.submittedAt;

  return (
    <div className="max-w-[860px]">
      <PageHeader eyebrow={data.period!.name} title="Kuesioner sudah terkirim">
        Terima kasih. Jawaban Anda tercatat sebagai data resmi lulusan, dan riwayat karier Anda ikut diperbarui.
      </PageHeader>
      {user?.portalOpen ? (
        <Notice tone="success" title="Menu alumni sudah terbuka" action={<ButtonLink to="/lowongan" variant="accent">Lihat lowongan</ButtonLink>}>
          Lamar ke perusahaan mitra yang sudah diverifikasi kampus dan daftar seminar.
        </Notice>
      ) : (
        <Notice tone="warn" title="Satu langkah lagi: lengkapi profil" action={<ButtonLink to="/profil">Lengkapi profil</ButtonLink>}>
          Lowongan, undangan perusahaan, lamaran, dan seminar terbuka setelah profil Anda lengkap.
        </Notice>
      )}

      <Card className="mt-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-h5">Ada perubahan sejak pengisian terakhir?</h2>
            <p className="mt-1 text-body-sm text-steel">
              Perbarui jawaban bila pekerjaan atau kondisi Anda berubah. Pembaruan dicatat sebagai pengisian baru; jawaban yang sudah terkirim tidak diubah dan tetap ada di riwayat.
            </p>
            {lastSent && <p className="mt-2 text-body-sm text-steel">Terakhir dikirim {formatDateTime(lastSent)} · {response.revisionCount} kali pengisian.</p>}
          </div>
          {response.canRevise && (
            <Button className="shrink-0" busy={start.isPending} onClick={() => start.mutate()}>
              Perbarui jawaban
            </Button>
          )}
        </div>
        {!response.canRevise && (
          <p className="mt-3 text-body-sm text-steel">Periode tracer sudah ditutup, jadi jawaban tidak bisa diperbarui. Catat perubahan pekerjaan di menu Riwayat karier.</p>
        )}
        {start.error && <div className="mt-3"><Notice tone="error">{(start.error as Error).message}</Notice></div>}
      </Card>

      <section className="mt-8" aria-labelledby="riwayat-tracer">
        <h2 id="riwayat-tracer" className="text-h5">Riwayat pengisian</h2>
        <p className="mb-4 mt-1 text-body-sm text-steel">Setiap pengiriman tersimpan apa adanya dan tidak bisa diedit.</p>
        {history.isPending ? <Loading what="riwayat" /> : history.isError ? <ErrorState error={history.error} retry={() => history.refetch()} /> : <RevisionHistory revisions={history.data} />}
      </section>
    </div>
  );
}

function CancelRevision({ responseId }: { responseId: string }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => post(`/alumni/tracer/${responseId}/revision/cancel`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tracer'] }),
  });
  return (
    <Button variant="secondary" busy={cancel.isPending} onClick={() => cancel.mutate()}>
      Batalkan pembaruan
    </Button>
  );
}

function SaveLabel({ state, retry }: { state: SaveState; retry: () => void }) {
  if (state.kind === 'saving') return <span className="text-steel">Menyimpan…</span>;
  if (state.kind === 'saved') return <span className="text-steel">Tersimpan otomatis pukul {formatTime(state.at)}</span>;
  if (state.kind === 'error')
    return (
      <span className="text-error">
        Gagal menyimpan.{' '}
        <button type="button" className="underline underline-offset-4" onClick={retry}>
          Simpan lagi
        </button>
      </span>
    );
  return <span className="text-steel">Jawaban tersimpan otomatis saat Anda mengisi</span>;
}
