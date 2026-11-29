import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { Badge, Button, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select, TableWrap } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import type { StudyProgramRef, TracerPeriod } from '../../lib/types';

type PeriodRow = TracerPeriod & { autoReminderDays: number[] | null; studyPrograms: { studyProgramId: string }[]; _count: { responses: number } };

const statusBadge = { draft: <Badge>Draf</Badge>, active: <Badge tone="success">Aktif</Badge>, closed: <Badge tone="neutral">Ditutup</Badge> };
const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function PeriodsPage() {
  const queryClient = useQueryClient();
  const periods = useQuery({ queryKey: ['periods'], queryFn: () => get<PeriodRow[]>('/admin/tracer-periods') });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['periods'] });
  const act = useMutation({ mutationFn: ({ id, kind }: { id: string; kind: 'activate' | 'close' }) => post(`/admin/tracer-periods/${id}/${kind}`), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => del(`/admin/tracer-periods/${id}`), onSuccess: refresh });
  const [creating, setCreating] = useState(false);
  const [extending, setExtending] = useState<PeriodRow | null>(null);

  return (
    <>
      <PageHeader eyebrow="Tracer study" title="Periode tracer" actions={<Button onClick={() => setCreating(true)}>Periode baru</Button>}>
        Mengaktifkan periode membuat daftar responden untuk semua alumni target dan mengunci kuesionernya. Periode wajib menentukan apakah job portal alumni terbuka.
      </PageHeader>
      {(act.error || remove.error) && <div className="mb-4"><Notice tone="error">{((act.error ?? remove.error) as Error).message}</Notice></div>}
      {periods.isPending ? (
        <Loading what="periode" />
      ) : periods.isError ? (
        <ErrorState error={periods.error} retry={() => periods.refetch()} />
      ) : !periods.data.length ? (
        <EmptyState title="Belum ada periode" action={<Button onClick={() => setCreating(true)}>Periode baru</Button>}>Periode menentukan angkatan yang diminta mengisi kuesioner.</EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[980px]">
            <thead>
              <tr>
                <th>Periode</th>
                <th>Angkatan</th>
                <th>Jadwal pengisian</th>
                <th className="text-right">Responden</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {periods.data.map((p) => (
                <tr key={p.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{p.name}</span>
                    <span className="block text-caption text-steel">
                      {p.questionnaire.title} v{p.questionnaire.version}
                      {p.studyPrograms.length > 0 ? ` · ${p.studyPrograms.length} jurusan` : ' · semua jurusan'}
                    </span>
                  </th>
                  <td className="whitespace-nowrap">{p.graduationYearFrom}{p.graduationYearTo !== p.graduationYearFrom && `–${p.graduationYearTo}`}</td>
                  <td>
                    <span className="block whitespace-nowrap">{formatDate(p.startsAt)} – {formatDate(p.endsAt)}</span>
                    {p.autoReminderDays?.length ? (
                      <span className="block text-caption text-steel">Pengingat {p.autoReminderDays.map((d) => (d >= 0 ? `H+${d}` : `H${d} tutup`)).join(', ')}</span>
                    ) : null}
                  </td>
                  <td className="text-right tabular-nums">{p._count.responses}</td>
                  <td><div className="flex flex-wrap gap-1">{statusBadge[p.status]}{p.isMandatory && <Badge tone="warn">Wajib</Badge>}</div></td>
                  <td className="text-right">
                    <RowActions>
                      {p.status === 'draft' && <IconButton icon="play" label="Aktifkan periode" tone="primary" busy={act.isPending && act.variables?.id === p.id} onClick={() => act.mutate({ id: p.id, kind: 'activate' })} />}
                      {p.status !== 'draft' && (
                        <IconButton icon={p.status === 'closed' ? 'rotate' : 'clock'} label={p.status === 'closed' ? 'Buka kembali periode' : 'Perpanjang periode'} onClick={() => setExtending(p)} />
                      )}
                      {p.status === 'active' && <IconButton icon="stop" label="Tutup periode" tone="danger" busy={act.isPending && act.variables?.id === p.id} onClick={() => act.mutate({ id: p.id, kind: 'close' })} />}
                      {p.status === 'draft' && <IconButton icon="trash" label="Hapus periode" tone="danger" busy={remove.isPending && remove.variables === p.id} onClick={() => remove.mutate(p.id)} />}
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title="Periode baru" description="Disimpan sebagai draf; aktifkan dari tabel setelah dicek." size="lg">
        {creating && <CreatePeriod onDone={() => { setCreating(false); refresh(); }} />}
      </Modal>
      <Modal
        open={!!extending}
        onClose={() => setExtending(null)}
        title={extending ? `${extending.status === 'closed' ? 'Buka kembali' : 'Perpanjang'} ${extending.name}` : 'Perpanjang'}
        description={extending && `Saat ini berakhir ${formatDateTime(extending.endsAt)}. Tanggal hanya bisa dimundurkan.`}
      >
        {extending && <ExtendForm period={extending} onDone={() => { setExtending(null); refresh(); }} />}
      </Modal>
    </>
  );
}

function ExtendForm({ period, onDone }: { period: PeriodRow; onDone: () => void }) {
  const [endsAt, setEndsAt] = useState(toLocal(new Date(period.endsAt)));
  const save = useMutation({ mutationFn: () => put(`/admin/tracer-periods/${period.id}`, { endsAt: new Date(endsAt).toISOString() }), onSuccess: onDone });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Field label={period.status === 'closed' ? 'Buka kembali sampai' : 'Perpanjang sampai'} hint="Hanya bisa diperpanjang.">
        {(p) => <Input {...p} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />}
      </Field>
      {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
      <div className="flex justify-end"><Button type="submit" busy={save.isPending} disabled={new Date(endsAt) <= new Date(period.endsAt)}>Simpan tanggal</Button></div>
    </form>
  );
}

function CreatePeriod({ onDone }: { onDone: () => void }) {
  const questionnaires = useQuery({ queryKey: ['questionnaires'], queryFn: () => get<{ id: string; title: string; version: number }[]>('/admin/questionnaires') });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const year = new Date().getFullYear() - 1;
  const [form, setForm] = useState({
    name: `Tracer Study Lulusan ${year}`,
    questionnaireId: '',
    graduationYearFrom: String(year),
    graduationYearTo: String(year),
    startsAt: toLocal(new Date()),
    endsAt: toLocal(new Date(Date.now() + 60 * 86_400_000)),
    isMandatory: true,
    studyProgramIds: [] as string[],
    autoReminderDays: '7, 14, -3',
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const create = useMutation({
    mutationFn: () =>
      post('/admin/tracer-periods', {
        ...form,
        graduationYearFrom: Number(form.graduationYearFrom),
        graduationYearTo: Number(form.graduationYearTo),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        autoReminderDays: form.autoReminderDays.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n)),
      }),
    onSuccess: onDone,
  });
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
      <div className="sm:col-span-2"><Field label="Nama" required>{(p) => <Input {...p} value={form.name} onChange={set('name')} />}</Field></div>
      <div className="sm:col-span-2">
        <Field label="Kuesioner" required>
          {(p) => (
            <Select {...p} value={form.questionnaireId} onChange={set('questionnaireId')}>
              <option value="">Pilih kuesioner</option>
              {questionnaires.data?.map((q) => <option key={q.id} value={q.id}>{q.title} (versi {q.version})</option>)}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Lulusan dari tahun" required>{(p) => <Input {...p} type="number" value={form.graduationYearFrom} onChange={set('graduationYearFrom')} />}</Field>
      <Field label="Sampai tahun" required>{(p) => <Input {...p} type="number" value={form.graduationYearTo} onChange={set('graduationYearTo')} />}</Field>
      <Field label="Mulai" required>{(p) => <Input {...p} type="datetime-local" value={form.startsAt} onChange={set('startsAt')} />}</Field>
      <Field label="Selesai" required>{(p) => <Input {...p} type="datetime-local" value={form.endsAt} onChange={set('endsAt')} />}</Field>
      <div className="sm:col-span-2">
        <Field label="Pengingat otomatis (hari)" hint="Angka positif = hari setelah mulai; negatif = hari sebelum tutup. Kosongkan bila tidak perlu.">
          {(p) => <Input {...p} value={form.autoReminderDays} onChange={set('autoReminderDays')} />}
        </Field>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="text-body-sm font-medium text-ink">Jurusan target</legend>
        <p className="text-caption text-steel">Tidak memilih = semua jurusan.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {programs.data?.map((p) => (
            <Checkbox
              key={p.id}
              label={`${p.level} ${p.name}`}
              checked={form.studyProgramIds.includes(p.id)}
              onChange={(e) => setForm((f) => ({ ...f, studyProgramIds: e.target.checked ? [...f.studyProgramIds, p.id] : f.studyProgramIds.filter((x) => x !== p.id) }))}
            />
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2"><Checkbox label="Wajib (job portal terkunci sampai kuesioner selesai)" checked={form.isMandatory} onChange={(e) => setForm((f) => ({ ...f, isMandatory: e.target.checked }))} /></div>
      {create.error && <div className="sm:col-span-2"><Notice tone="error">{(create.error as Error).message}</Notice></div>}
      <div className="flex justify-end sm:col-span-2"><Button type="submit" busy={create.isPending} disabled={!form.questionnaireId || form.name.trim().length < 3}>Simpan sebagai draf</Button></div>
      </form>
  );
}
