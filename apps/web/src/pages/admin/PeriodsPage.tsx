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
  const [editing, setEditing] = useState<PeriodRow | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  return (
    <>
      <PageHeader eyebrow="Tracer study" title="Periode tracer" actions={<Button onClick={() => setCreating(true)}>Periode baru</Button>}>
        Mengaktifkan periode membuat daftar responden untuk semua alumni target dan mengunci kuesionernya. Periode wajib menentukan apakah job portal alumni terbuka.
      </PageHeader>
      {savedNote && <div className="mb-4"><Notice tone="success">{savedNote}</Notice></div>}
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
                      <IconButton icon="pencil" label="Ubah periode & jadwal pengisian" onClick={() => setEditing(p)} />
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
        {creating && <PeriodForm onDone={() => { setCreating(false); refresh(); }} />}
      </Modal>
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Ubah ${editing.name}` : 'Ubah periode'}
        description={editing && `Jadwal saat ini ${formatDateTime(editing.startsAt)} – ${formatDateTime(editing.endsAt)}.`}
        size="lg"
      >
        {editing && <PeriodForm period={editing} onDone={(note) => { setEditing(null); setSavedNote(note ?? null); refresh(); }} />}
      </Modal>
    </>
  );
}

/**
 * Membuat atau mengubah periode.
 * Draf: semua isian bisa diubah. Aktif/ditutup: nama, jadwal pengisian, dan pengingat saja;
 * kuesioner, angkatan, jurusan target, dan status wajib terkunci karena responden sudah dibuat.
 */
type SaveResult = { respondents?: { added: number; removed: number; kept: number } | null };

function PeriodForm({ period, onDone }: { period?: PeriodRow; onDone: (note?: string) => void }) {
  const questionnaires = useQuery({ queryKey: ['questionnaires'], queryFn: () => get<{ id: string; title: string; version: number }[]>('/admin/questionnaires') });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const year = new Date().getFullYear() - 1;
  const locked = !!period && period.status !== 'draft';
  const [form, setForm] = useState(() =>
    period
      ? {
          name: period.name,
          questionnaireId: period.questionnaire.id,
          graduationYearFrom: String(period.graduationYearFrom),
          graduationYearTo: String(period.graduationYearTo),
          startsAt: toLocal(new Date(period.startsAt)),
          endsAt: toLocal(new Date(period.endsAt)),
          isMandatory: period.isMandatory,
          studyProgramIds: period.studyPrograms.map((x) => x.studyProgramId),
          autoReminderDays: (period.autoReminderDays ?? []).join(', '),
        }
      : {
          name: `Tracer Study Lulusan ${year}`,
          questionnaireId: '',
          graduationYearFrom: String(year),
          graduationYearTo: String(year),
          startsAt: toLocal(new Date()),
          endsAt: toLocal(new Date(Date.now() + 60 * 86_400_000)),
          isMandatory: true,
          studyProgramIds: [] as string[],
          autoReminderDays: '7, 14, -3',
        },
  );
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const reminderDays = () => form.autoReminderDays.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n));
  const save = useMutation({
    mutationFn: () => {
      const schedule = {
        name: form.name.trim(),
        graduationYearFrom: Number(form.graduationYearFrom),
        graduationYearTo: Number(form.graduationYearTo),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        autoReminderDays: reminderDays(),
      };
      const body = locked
        ? schedule
        : {
            ...schedule,
            questionnaireId: form.questionnaireId,
            isMandatory: form.isMandatory,
            studyProgramIds: form.studyProgramIds,
          };
      return period ? put<SaveResult>(`/admin/tracer-periods/${period.id}`, body) : post<SaveResult>('/admin/tracer-periods', body);
    },
    onSuccess: (res) => {
      const r = res?.respondents;
      onDone(
        r
          ? `Angkatan ${form.graduationYearFrom}–${form.graduationYearTo} disimpan. Responden: ${r.added} alumni ditambahkan, ${r.removed} yang belum mengisi dikeluarkan${r.kept ? `, ${r.kept} di luar rentang tetap disimpan karena sudah mengisi` : ''}.`
          : period
            ? `Perubahan ${form.name.trim()} disimpan.`
            : undefined,
      );
    },
  });

  const start = new Date(form.startsAt);
  const end = new Date(form.endsAt);
  const now = new Date();
  const badRange = !(end > start);
  const yFrom = Number(form.graduationYearFrom);
  const yTo = Number(form.graduationYearTo);
  const badYears = !Number.isInteger(yFrom) || !Number.isInteger(yTo) || yFrom < 1990 || yTo > 2100 || yTo < yFrom;
  const yearsChanged = locked && (yFrom !== period!.graduationYearFrom || yTo !== period!.graduationYearTo);
  // Dampak perubahan jadwal pada status periode, ditampilkan sebelum disimpan.
  const effect =
    period?.status === 'closed' && end > now
      ? 'Tanggal selesai di masa depan akan membuka kembali periode ini; alumni bisa mengisi lagi.'
      : period?.status === 'active' && end <= now
        ? 'Tanggal selesai sudah lewat: periode akan langsung ditutup saat disimpan.'
        : period?.status === 'active' && start > now
          ? 'Tanggal mulai di masa depan: kuesioner disembunyikan dari alumni sampai tanggal itu.'
          : null;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
      {locked && (
        <div className="sm:col-span-2">
          <Notice tone="info">
            Periode ini sudah diaktifkan ({period!._count.responses} responden). Yang bisa diubah: nama, angkatan lulusan, jadwal pengisian, dan pengingat. Kuesioner, jurusan target, dan status wajib terkunci.
          </Notice>
        </div>
      )}
      <div className="sm:col-span-2"><Field label="Nama" required>{(p) => <Input {...p} value={form.name} onChange={set('name')} maxLength={150} />}</Field></div>
      <div className="sm:col-span-2">
        <Field label="Kuesioner" required>
          {(p) => (
            <Select {...p} value={form.questionnaireId} onChange={set('questionnaireId')} disabled={locked}>
              <option value="">Pilih kuesioner</option>
              {questionnaires.data?.map((q) => <option key={q.id} value={q.id}>{q.title} (versi {q.version})</option>)}
              {period && !questionnaires.data?.some((q) => q.id === period.questionnaire.id) && (
                <option value={period.questionnaire.id}>{period.questionnaire.title} (versi {period.questionnaire.version})</option>
              )}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Lulusan dari tahun" required>{(p) => <Input {...p} type="number" min={1990} max={2100} value={form.graduationYearFrom} onChange={set('graduationYearFrom')} />}</Field>
      <Field label="Sampai tahun" required error={badYears ? 'Rentang tahun tidak valid (sampai tahun ≥ dari tahun).' : undefined}>
        {(p) => <Input {...p} type="number" min={1990} max={2100} value={form.graduationYearTo} onChange={set('graduationYearTo')} />}
      </Field>
      {yearsChanged && !badYears && (
        <div className="sm:col-span-2">
          <Notice tone="warn">
            Daftar responden ikut disesuaikan: alumni lulusan {yFrom}–{yTo} yang belum terdaftar ditambahkan. Alumni di luar rentang yang belum mengisi dikeluarkan; yang sudah mulai mengisi atau selesai tetap disimpan.
          </Notice>
        </div>
      )}
      <Field label="Mulai pengisian" required>{(p) => <Input {...p} type="datetime-local" value={form.startsAt} onChange={set('startsAt')} />}</Field>
      <Field label="Selesai pengisian" required error={badRange ? 'Harus setelah tanggal mulai.' : undefined}>
        {(p) => <Input {...p} type="datetime-local" value={form.endsAt} onChange={set('endsAt')} />}
      </Field>
      {effect && <div className="sm:col-span-2"><Notice tone="warn">{effect}</Notice></div>}
      <div className="sm:col-span-2">
        <Field label="Pengingat otomatis (hari)" hint="Angka positif = hari setelah mulai; negatif = hari sebelum tutup. Kosongkan bila tidak perlu.">
          {(p) => <Input {...p} value={form.autoReminderDays} onChange={set('autoReminderDays')} />}
        </Field>
      </div>
      <fieldset className="sm:col-span-2" disabled={locked}>
        <legend className="text-body-sm font-medium text-ink">Jurusan target</legend>
        <p className="text-caption text-steel">Tidak memilih = semua jurusan.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {programs.data?.map((p) => (
            <Checkbox
              key={p.id}
              label={`${p.level} ${p.name}`}
              checked={form.studyProgramIds.includes(p.id)}
              disabled={locked}
              onChange={(e) => setForm((f) => ({ ...f, studyProgramIds: e.target.checked ? [...f.studyProgramIds, p.id] : f.studyProgramIds.filter((x) => x !== p.id) }))}
            />
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <Checkbox label="Wajib (menu alumni terkunci sampai kuesioner selesai)" checked={form.isMandatory} disabled={locked} onChange={(e) => setForm((f) => ({ ...f, isMandatory: e.target.checked }))} />
      </div>
      {save.error && <div className="sm:col-span-2"><Notice tone="error">{(save.error as Error).message}</Notice></div>}
      {/* Menempel di dasar modal seperti footer modal lain; -bottom-5 menutup padding badan modal supaya tidak ada celah di bawahnya. */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end border-t border-hairline-soft bg-surface-soft px-5 py-3 sm:col-span-2 sm:-mx-6 sm:px-6">
        <Button type="submit" busy={save.isPending} disabled={!form.questionnaireId || form.name.trim().length < 3 || badRange || badYears}>
          {period ? 'Simpan perubahan' : 'Simpan sebagai draf'}
        </Button>
      </div>
    </form>
  );
}

