import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IconButton, IconLink, RowActions } from '../../components/IconButton';
import { Badge, Button, ButtonLink, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Modal, Mono, Notice, PageHeader, Select, TableWrap, Textarea } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';
import type { Question, QuestionType, Section } from '../../lib/types';

interface QuestionnaireRow {
  id: string;
  title: string;
  type: 'kemdikti' | 'internal';
  version: number;
  isLocked: boolean;
  _count: { questions: number; tracerPeriods: number };
}

interface QuestionnaireFull extends QuestionnaireRow {
  sections: (Section & { sortOrder: number; questions: (Question & { mapsTo: string | null })[] })[];
}

const typeLabel: Record<QuestionType, string> = {
  short_text: 'Teks singkat',
  long_text: 'Teks panjang',
  number: 'Angka',
  date: 'Tanggal',
  single_choice: 'Pilihan tunggal',
  multiple_choice: 'Pilihan ganda',
  scale: 'Skala',
  dropdown: 'Dropdown',
};
const CHOICE: QuestionType[] = ['single_choice', 'multiple_choice', 'dropdown'];
const mapsToLabel: Record<string, string> = {
  activity_type: 'Kegiatan (nilai internal atau kode F8)',
  organization_name: 'Nama perusahaan/kampus',
  position: 'Jabatan',
  start_date: 'Tanggal mulai',
  waiting_months: 'Masa tunggu dalam bulan (F502)',
  employment_type: 'Jenis hubungan kerja',
  salary_range_id: 'Rentang gaji (nilai = id rentang)',
  salary_amount: 'Gaji dalam rupiah (F505)',
  field_relevance: 'Kesesuaian bidang (tinggi/sedang/rendah atau kode F14)',
  province: 'Provinsi',
};
/** Alasan kuesioner tidak bisa dihapus (null = boleh). Aturan yang sama dicek ulang di API. */
const deleteBlocker = (q: QuestionnaireRow) =>
  q.isLocked ? 'Kuesioner terkunci tidak bisa dihapus' : q._count.tracerPeriods > 0 ? 'Masih dipakai periode tracer' : null;

/** Konfirmasi sebelum menghapus; penghapusan tidak bisa dibatalkan. */
function ConfirmDelete({ open, title, children, busy, error, onConfirm, onClose }: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  busy: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button variant="danger" busy={busy} onClick={onConfirm}>Hapus</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-body-sm text-charcoal">
        {children}
        <p>Tindakan ini tidak bisa dibatalkan.</p>
        {error ? <Notice tone="error">{(error as Error).message}</Notice> : null}
      </div>
    </Modal>
  );
}

const operatorLabel = { equals: 'sama dengan', not_equals: 'tidak sama dengan', in: 'salah satu dari', not_in: 'bukan salah satu dari', answered: 'sudah dijawab' } as const;

export function QuestionnairesPage() {
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['questionnaires'], queryFn: () => get<QuestionnaireRow[]>('/admin/questionnaires') });
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'kemdikti' | 'internal'>('kemdikti');
  const [creating, setCreating] = useState(false);
  const create = useMutation({ mutationFn: () => post<QuestionnaireRow>('/admin/questionnaires', { title, type }), onSuccess: (q) => navigate(`/admin/kuesioner/${q.id}`) });
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState<QuestionnaireRow | null>(null);
  const remove = useMutation({
    mutationFn: (q: QuestionnaireRow) => del(`/admin/questionnaires/${q.id}`),
    onSuccess: () => {
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['questionnaires'] });
    },
  });

  return (
    <>
      <PageHeader eyebrow="Tracer study" title="Kuesioner" actions={<Button onClick={() => setCreating(true)}>Kuesioner baru</Button>}>
        Kuesioner yang sudah dipakai periode aktif dikunci agar jawaban lama tetap bermakna. Untuk mengubahnya, buat versi baru.
      </PageHeader>
      {list.isPending ? (
        <Loading what="kuesioner" />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState title="Belum ada kuesioner" action={<Button onClick={() => setCreating(true)}>Kuesioner baru</Button>}>Periode tracer butuh kuesioner sebelum bisa dibuat.</EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[800px]">
            <thead>
              <tr>
                <th>Kuesioner</th>
                <th>Jenis</th>
                <th className="text-right">Versi</th>
                <th className="text-right">Pertanyaan</th>
                <th className="text-right">Dipakai periode</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((q) => (
                <tr key={q.id}>
                  <th scope="row" className="font-medium text-ink">{q.title}</th>
                  <td>{q.type === 'kemdikti' ? 'Standar Kemdiktisaintek' : 'Internal kampus'}</td>
                  <td className="text-right tabular-nums">{q.version}</td>
                  <td className="text-right tabular-nums">{q._count.questions}</td>
                  <td className="text-right tabular-nums">{q._count.tracerPeriods}</td>
                  <td>{q.isLocked ? <Badge>Terkunci</Badge> : <Badge tone="info">Bisa diubah</Badge>}</td>
                  <td className="text-right">
                    <RowActions>
                      <IconLink to={`/admin/kuesioner/${q.id}`} icon={q.isLocked ? 'eye' : 'pencil'} label={q.isLocked ? 'Lihat kuesioner' : 'Ubah kuesioner'} />
                      <IconButton
                        icon="trash"
                        tone="danger"
                        label={deleteBlocker(q) ?? 'Hapus kuesioner'}
                        disabled={!!deleteBlocker(q)}
                        onClick={() => {
                          remove.reset();
                          setDeleting(q);
                        }}
                      />
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <ConfirmDelete
        open={!!deleting}
        title="Hapus kuesioner?"
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      >
        <p>
          Kuesioner <strong>{deleting?.title}</strong> (versi {deleting?.version}) beserta {deleting?._count.questions ?? 0} pertanyaan, opsi, dan kondisi tampilnya akan dihapus.
        </p>
      </ConfirmDelete>
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Kuesioner baru"
        description="Setelah dibuat, Anda diarahkan ke editor untuk menambah bagian dan pertanyaan."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)}>Batal</Button>
            <Button busy={create.isPending} disabled={title.trim().length < 3} onClick={() => create.mutate()}>Buat kuesioner</Button>
          </>
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <Field label="Judul" required>{(p) => <Input {...p} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="Jenis">
            {(p) => (
              <Select {...p} value={type} onChange={(e) => setType(e.target.value as 'kemdikti' | 'internal')}>
                <option value="kemdikti">Standar Kemdiktisaintek</option>
                <option value="internal">Internal kampus</option>
              </Select>
            )}
          </Field>
          {create.error && <Notice tone="error">{(create.error as Error).message}</Notice>}
          <button type="submit" hidden />
        </form>
      </Modal>
    </>
  );
}

export function QuestionnaireEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['questionnaire', id], queryFn: () => get<QuestionnaireFull>(`/admin/questionnaires/${id}`) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['questionnaire', id] });
  const [sectionTitle, setSectionTitle] = useState('');
  const addSection = useMutation({ mutationFn: () => post(`/admin/questionnaires/${id}/sections`, { title: sectionTitle }), onSuccess: () => { setSectionTitle(''); refresh(); } });
  const duplicate = useMutation({ mutationFn: () => post<QuestionnaireRow>(`/admin/questionnaires/${id}/duplicate`), onSuccess: (n) => navigate(`/admin/kuesioner/${n.id}`) });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const removeQuestionnaire = useMutation({
    mutationFn: () => del(`/admin/questionnaires/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['questionnaires'] });
      navigate('/admin/kuesioner', { replace: true });
    },
  });
  const reorder = useMutation({
    mutationFn: (sections: { id: string; questionIds: string[] }[]) => put(`/admin/questionnaires/${id}/order`, { sections }),
    onSuccess: refresh,
  });

  if (q.isPending) return <Loading what="kuesioner" />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const data = q.data;
  const all = data.sections.flatMap((s) => s.questions);
  const order = () => data.sections.map((s) => ({ id: s.id, questionIds: s.questions.map((x) => x.id) }));
  const move = (sIndex: number, qIndex: number, dir: -1 | 1) => {
    const o = order();
    const list = o[sIndex].questionIds;
    const j = qIndex + dir;
    if (j < 0 || j >= list.length) return;
    [list[qIndex], list[j]] = [list[j], list[qIndex]];
    reorder.mutate(o);
  };
  const moveSection = (i: number, dir: -1 | 1) => {
    const o = order();
    const j = i + dir;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    reorder.mutate(o);
  };

  return (
    <div className="max-w-[1120px]">
      <Link to="/admin/kuesioner" className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">Semua kuesioner</Link>
      <PageHeader
        eyebrow={`Versi ${data.version} · ${all.length} pertanyaan`}
        title={data.title}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" busy={duplicate.isPending} onClick={() => duplicate.mutate()}>Buat versi baru</Button>
            {!deleteBlocker(data) && (
              <Button
                variant="danger"
                onClick={() => {
                  removeQuestionnaire.reset();
                  setConfirmDelete(true);
                }}
              >
                Hapus kuesioner
              </Button>
            )}
          </div>
        }
      >
        {data.isLocked ? 'Terkunci karena sudah dipakai periode. Buat versi baru untuk mengubah.' : 'Perubahan tersimpan langsung. Kuesioner terkunci begitu periode yang memakainya diaktifkan.'}
      </PageHeader>
      <ConfirmDelete
        open={confirmDelete}
        title="Hapus kuesioner?"
        busy={removeQuestionnaire.isPending}
        error={removeQuestionnaire.error}
        onConfirm={() => removeQuestionnaire.mutate()}
        onClose={() => setConfirmDelete(false)}
      >
        <p>
          Kuesioner <strong>{data.title}</strong> beserta {data.sections.length} bagian dan {all.length} pertanyaan akan dihapus.
        </p>
      </ConfirmDelete>
      {(reorder.error || duplicate.error) && <div className="mb-4"><Notice tone="error">{((reorder.error ?? duplicate.error) as Error).message}</Notice></div>}

      <div className="flex flex-col gap-8">
        {data.sections.map((s, si) => (
          <SectionBlock key={s.id} section={s} index={si} total={data.sections.length} locked={data.isLocked} allQuestions={all} onChange={refresh} onMove={moveSection} onMoveQuestion={(qi, dir) => move(si, qi, dir)} />
        ))}
      </div>

      {!data.isLocked && (
        <form
          className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            addSection.mutate();
          }}
        >
          <div className="flex-1"><Field label="Bagian baru">{(p) => <Input {...p} value={sectionTitle} onChange={(e) => setSectionTitle(e.target.value)} placeholder="Judul bagian" />}</Field></div>
          <Button type="submit" variant="secondary" busy={addSection.isPending} disabled={sectionTitle.trim().length < 2}>Tambah bagian</Button>
        </form>
      )}
      {addSection.error && <div className="mt-3"><Notice tone="error">{(addSection.error as Error).message}</Notice></div>}
      {!data.sections.length && <EmptyState title="Belum ada bagian">Tambahkan bagian, lalu pertanyaan di dalamnya.</EmptyState>}
      <div className="mt-8"><ButtonLink to="/admin/periode" variant="ghost">Pakai di periode tracer</ButtonLink></div>
    </div>
  );
}

function SectionBlock({ section: s, index, total, locked, allQuestions, onChange, onMove, onMoveQuestion }: {
  section: QuestionnaireFull['sections'][number];
  index: number;
  total: number;
  locked: boolean;
  allQuestions: Question[];
  onChange: () => void;
  onMove: (i: number, dir: -1 | 1) => void;
  onMoveQuestion: (qi: number, dir: -1 | 1) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => del(`/admin/sections/${s.id}`),
    onSuccess: () => {
      setConfirming(false);
      onChange();
    },
  });
  return (
    <section className="rounded-xl border border-hairline bg-panel">
      <header className="flex flex-col gap-2 border-b border-hairline-soft p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Bagian {index + 1}</p>
          <h2 className="text-h5">{s.title}</h2>
          {s.description && <p className="text-body-sm text-steel">{s.description}</p>}
        </div>
        {!locked && (
          <RowActions>
            <IconButton icon="arrowUp" label="Naikkan bagian" disabled={index === 0} onClick={() => onMove(index, -1)} />
            <IconButton icon="arrowDown" label="Turunkan bagian" disabled={index === total - 1} onClick={() => onMove(index, 1)} />
            <IconButton
              icon="trash"
              label="Hapus bagian"
              tone="danger"
              onClick={() => {
                remove.reset();
                setConfirming(true);
              }}
            />
          </RowActions>
        )}
      </header>
      <ConfirmDelete open={confirming} title="Hapus bagian?" busy={remove.isPending} error={remove.error} onConfirm={() => remove.mutate()} onClose={() => setConfirming(false)}>
        <p>
          Bagian <strong>{s.title}</strong>{s.questions.length ? ` beserta ${s.questions.length} pertanyaan di dalamnya` : ''} akan dihapus. Kondisi tampil pertanyaan lain yang bergantung pada pertanyaan di bagian ini ikut terhapus.
        </p>
      </ConfirmDelete>
      <ol className="divide-y divide-hairline-soft">
        {s.questions.map((q, qi) => (
          <QuestionRow key={q.id} question={q} locked={locked} allQuestions={allQuestions} onChange={onChange} canUp={qi > 0} canDown={qi < s.questions.length - 1} onMove={(dir) => onMoveQuestion(qi, dir)} />
        ))}
      </ol>
      {!locked && (
        <div className="border-t border-hairline-soft p-4">
          {adding ? <QuestionForm sectionId={s.id} onDone={() => { setAdding(false); onChange(); }} onCancel={() => setAdding(false)} /> : <Button variant="secondary" onClick={() => setAdding(true)}>Tambah pertanyaan</Button>}
        </div>
      )}
    </section>
  );
}

function QuestionRow({ question: q, locked, allQuestions, onChange, canUp, canDown, onMove }: {
  question: Question & { mapsTo: string | null };
  locked: boolean;
  allQuestions: Question[];
  onChange: () => void;
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'conditions'>('view');
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => del(`/admin/questions/${q.id}`),
    onSuccess: () => {
      setConfirming(false);
      onChange();
    },
  });
  const dependents = allQuestions.filter((x) => x.conditions.some((c) => String(c.dependsOnQuestionId) === q.id)).length;
  const source = (id: string) => allQuestions.find((x) => x.id === String(id));

  return (
    <li className="p-4">
      {mode === 'edit' ? (
        <QuestionForm question={q} onDone={() => { setMode('view'); onChange(); }} onCancel={() => setMode('view')} />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-body-md text-ink">
                {q.text} {!q.isRequired && <span className="text-body-sm text-steel">(opsional)</span>}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-steel">
                <span>{typeLabel[q.type]}</span>
                {q.code && <Mono>{q.code}</Mono>}
                {q.mapsTo && <Badge tone="info">Karier: {mapsToLabel[q.mapsTo] ?? q.mapsTo}</Badge>}
              </p>
              {q.options.length > 0 && <p className="mt-1 text-caption text-steel">Opsi: {q.options.map((o) => `${o.label} (${o.value})`).join(' · ')}</p>}
              {q.conditions.length > 0 && (
                <p className="mt-1 text-caption text-charcoal">
                  Tampil bila{' '}
                  {q.conditions
                    .map((c) => `"${source(c.dependsOnQuestionId)?.text.slice(0, 40) ?? '?'}" ${operatorLabel[c.operator]}${c.operator === 'answered' ? '' : ` ${Array.isArray(c.value) ? (c.value as string[]).join(', ') : String(c.value)}`}`)
                    .join(c2sep(q.conditions))}
                </p>
              )}
            </div>
            {!locked && (
              <RowActions className="shrink-0">
                <IconButton icon="arrowUp" label="Naikkan pertanyaan" disabled={!canUp} onClick={() => onMove(-1)} />
                <IconButton icon="arrowDown" label="Turunkan pertanyaan" disabled={!canDown} onClick={() => onMove(1)} />
                <IconButton icon="pencil" label="Ubah pertanyaan" onClick={() => setMode('edit')} />
                <IconButton
                  icon="branch"
                  label={mode === 'conditions' ? 'Tutup kondisi tampil' : 'Atur kondisi tampil'}
                  tone={mode === 'conditions' ? 'primary' : 'neutral'}
                  onClick={() => setMode(mode === 'conditions' ? 'view' : 'conditions')}
                />
                <IconButton
                  icon="trash"
                  label="Hapus pertanyaan"
                  tone="danger"
                  onClick={() => {
                    remove.reset();
                    setConfirming(true);
                  }}
                />
              </RowActions>
            )}
          </div>
          <ConfirmDelete open={confirming} title="Hapus pertanyaan?" busy={remove.isPending} error={remove.error} onConfirm={() => remove.mutate()} onClose={() => setConfirming(false)}>
            <p>
              Pertanyaan <strong>{q.text}</strong> beserta opsinya akan dihapus.
              {dependents > 0 && ` ${dependents} pertanyaan lain memakai pertanyaan ini sebagai syarat tampil; syarat itu ikut terhapus sehingga pertanyaannya selalu tampil.`}
            </p>
          </ConfirmDelete>
          {mode === 'conditions' && <ConditionsEditor question={q} candidates={allQuestions.filter((x) => x.id !== q.id)} onDone={() => { setMode('view'); onChange(); }} />}
        </>
      )}
    </li>
  );
}

const c2sep = (conds: { groupNo: number }[]) => (new Set(conds.map((c) => c.groupNo)).size > 1 ? ' atau ' : ' dan ');

function QuestionForm({ sectionId, question, onDone, onCancel }: { sectionId?: string; question?: Question & { mapsTo: string | null }; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    type: (question?.type ?? 'single_choice') as QuestionType,
    text: question?.text ?? '',
    helpText: question?.helpText ?? '',
    isRequired: question?.isRequired ?? true,
    code: question?.code ?? '',
    mapsTo: question?.mapsTo ?? '',
    options: question?.options.map((o) => `${o.label} = ${o.value}`).join('\n') ?? '',
    min: String(question?.validation?.min ?? 1),
    max: String(question?.validation?.max ?? 5),
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const choice = CHOICE.includes(form.type);
  const save = useMutation({
    mutationFn: () => {
      const options = choice
        ? form.options.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
            const [label, value] = l.split('=').map((x) => x.trim());
            return { label, value: value || label.toLowerCase().replace(/\s+/g, '_').slice(0, 50) };
          })
        : undefined;
      const body = {
        type: form.type,
        text: form.text,
        helpText: form.helpText || undefined,
        isRequired: form.isRequired,
        code: form.code || undefined,
        mapsTo: form.mapsTo || undefined,
        options,
        validation: form.type === 'scale' || form.type === 'number' ? { min: Number(form.min), max: Number(form.max) } : undefined,
      };
      return question ? put(`/admin/questions/${question.id}`, body) : post(`/admin/sections/${sectionId}/questions`, body);
    },
    onSuccess: onDone,
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
      <div className="sm:col-span-2"><Field label="Pertanyaan" required>{(p) => <Textarea {...p} rows={2} value={form.text} onChange={set('text')} />}</Field></div>
      <Field label="Jenis jawaban">
        {(p) => (
          <Select {...p} value={form.type} onChange={set('type')}>
            {Object.entries(typeLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Kode variabel Kemdikti" hint="Mis. f8, f502. Dipakai untuk pemetaan ekspor.">{(p) => <Input {...p} value={form.code} onChange={set('code')} maxLength={30} />}</Field>
      {choice && (
        <div className="sm:col-span-2">
          <Field label="Opsi" hint="Satu opsi per baris, format: Label = nilai_ekspor" required>{(p) => <Textarea {...p} rows={4} value={form.options} onChange={set('options')} />}</Field>
        </div>
      )}
      {(form.type === 'scale' || form.type === 'number') && (
        <>
          <Field label="Nilai minimum">{(p) => <Input {...p} type="number" value={form.min} onChange={set('min')} />}</Field>
          <Field label="Nilai maksimum">{(p) => <Input {...p} type="number" value={form.max} onChange={set('max')} />}</Field>
        </>
      )}
      <div className="sm:col-span-2"><Field label="Petunjuk">{(p) => <Input {...p} value={form.helpText} onChange={set('helpText')} />}</Field></div>
      <Field label="Isi riwayat karier dari jawaban ini" hint="Jawaban otomatis ditulis ke riwayat karier saat kuesioner dikirim.">
        {(p) => (
          <Select {...p} value={form.mapsTo} onChange={set('mapsTo')}>
            <option value="">Tidak dipetakan</option>
            {Object.entries(mapsToLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        )}
      </Field>
      <div className="flex items-end"><Checkbox label="Wajib dijawab" checked={form.isRequired} onChange={(e) => setForm((f) => ({ ...f, isRequired: e.target.checked }))} /></div>
      {save.error && <div className="sm:col-span-2"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" busy={save.isPending} disabled={form.text.trim().length < 3}>{question ? 'Simpan pertanyaan' : 'Tambah pertanyaan'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}

interface CondRow {
  dependsOnQuestionId: string;
  operator: keyof typeof operatorLabel;
  value: string;
  groupNo: number;
}

function ConditionsEditor({ question, candidates, onDone }: { question: Question; candidates: Question[]; onDone: () => void }) {
  const [rows, setRows] = useState<CondRow[]>(
    question.conditions.map((c) => ({ dependsOnQuestionId: String(c.dependsOnQuestionId), operator: c.operator, value: Array.isArray(c.value) ? (c.value as string[]).join(', ') : c.value === null || c.value === undefined ? '' : String(c.value), groupNo: c.groupNo })),
  );
  const save = useMutation({
    mutationFn: () =>
      put(`/admin/questions/${question.id}/conditions`, {
        conditions: rows.map((r) => ({
          dependsOnQuestionId: r.dependsOnQuestionId,
          operator: r.operator,
          groupNo: r.groupNo,
          value: r.operator === 'answered' ? undefined : r.operator === 'in' || r.operator === 'not_in' ? r.value.split(',').map((x) => x.trim()).filter(Boolean) : r.value.trim(),
        })),
      }),
    onSuccess: onDone,
  });
  const update = (i: number, patch: Partial<CondRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="mt-4 rounded-md bg-surface p-4">
      <p className="text-body-sm text-charcoal">Pertanyaan ini tampil bila semua aturan dalam satu grup terpenuhi; antar grup cukup salah satu. Nilai pilihan memakai nilai ekspor opsi. Tanpa aturan = selalu tampil.</p>
      <ul className="mt-3 flex flex-col gap-3">
        {rows.map((r, i) => {
          const src = candidates.find((c) => c.id === r.dependsOnQuestionId);
          return (
            <li key={i} className="grid gap-2 sm:grid-cols-[70px_minmax(0,1fr)_160px_minmax(0,1fr)_auto]">
              <Field label="Grup">{(p) => <Input {...p} type="number" min={1} max={20} value={r.groupNo} onChange={(e) => update(i, { groupNo: Number(e.target.value) || 1 })} />}</Field>
              <Field label="Pertanyaan sumber">
                {(p) => (
                  <Select {...p} value={r.dependsOnQuestionId} onChange={(e) => update(i, { dependsOnQuestionId: e.target.value })}>
                    <option value="">Pilih</option>
                    {candidates.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code}: ` : ''}{c.text.slice(0, 60)}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Operator">
                {(p) => (
                  <Select {...p} value={r.operator} onChange={(e) => update(i, { operator: e.target.value as CondRow['operator'] })}>
                    {Object.entries(operatorLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                )}
              </Field>
              {r.operator === 'answered' ? <div /> : src && src.options.length ? (
                <Field label="Nilai" hint={r.operator === 'in' || r.operator === 'not_in' ? 'Pisahkan dengan koma' : undefined}>
                  {(p) => <Input {...p} list={`opts-${question.id}-${i}`} value={r.value} onChange={(e) => update(i, { value: e.target.value })} />}
                </Field>
              ) : (
                <Field label="Nilai">{(p) => <Input {...p} value={r.value} onChange={(e) => update(i, { value: e.target.value })} />}</Field>
              )}
              {src && <datalist id={`opts-${question.id}-${i}`}>{src.options.map((o) => <option key={o.id} value={o.value}>{o.label}</option>)}</datalist>}
              <div className="flex items-end"><IconButton icon="trash" label="Hapus syarat" tone="danger" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} /></div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setRows((rs) => [...rs, { dependsOnQuestionId: '', operator: 'equals', value: '', groupNo: rs[rs.length - 1]?.groupNo ?? 1 }])}>Tambah aturan</Button>
        <Button busy={save.isPending} disabled={rows.some((r) => !r.dependsOnQuestionId)} onClick={() => save.mutate()}>Simpan kondisi</Button>
      </div>
      {save.error && <div className="mt-3"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
    </div>
  );
}
