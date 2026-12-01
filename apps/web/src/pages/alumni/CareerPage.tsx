import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Loading, Notice, PageHeader, Select } from '../../components/ui';
import { RegionFields } from '../../components/RegionFields';
import { get, post } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { activityLabel, employmentTypeLabel, relevanceLabel } from '../../lib/labels';
import type { CareerEntry } from '../../lib/types';

const sourceLabel = { manual: 'Diisi manual', questionnaire: 'Dari kuesioner', hired: 'Dari rekrutmen portal' };

const emptyForm = {
  activityType: 'bekerja',
  organizationName: '',
  position: '',
  employmentType: '',
  salaryRangeId: '',
  fieldRelevance: '',
  province: '',
  startDate: '',
  endDate: '',
};

export function CareerPage() {
  const query = useQuery({ queryKey: ['career'], queryFn: () => get<CareerEntry[]>('/alumni/career-entries') });
  const [adding, setAdding] = useState(false);

  if (query.isPending) return <Loading what="riwayat karier" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const current = query.data.find((e) => e.isCurrent);

  return (
    <div>
      <PageHeader
        eyebrow="Karier"
        title="Riwayat karier"
        actions={!adding && <Button onClick={() => setAdding(true)}>Tambah kegiatan</Button>}
      >
        Pekerjaan lama tidak ditimpa. Kegiatan baru menutup kegiatan sebelumnya secara otomatis, dan kampus memakai data ini untuk laporan IKU lulusan.
      </PageHeader>

      {adding && <AddCareerForm currentStart={current?.startDate} onClose={() => setAdding(false)} />}

      {!query.data.length ? (
        !adding && (
          <EmptyState title="Belum ada riwayat" action={<Button onClick={() => setAdding(true)}>Tambah kegiatan pertama</Button>}>
            Isi kegiatan Anda sekarang: bekerja, berwiraswasta, studi lanjut, atau sedang mencari kerja.
          </EmptyState>
        )
      ) : (
        <ol className="relative mt-2 border-l border-hairline pl-6">
          {query.data.map((e) => (
            <li key={e.id} className="relative pb-8 last:pb-0">
              <span
                aria-hidden
                className={`absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full ${e.isCurrent ? 'bg-brand ring-2 ring-brand-deep' : 'bg-control'}`}
              />
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-body-md font-semibold text-ink">
                  {e.position ? `${e.position} · ` : ''}
                  {e.organizationName ?? activityLabel[e.activityType]}
                </p>
                {e.isCurrent && <Badge tone="success">Saat ini</Badge>}
              </div>
              <p className="mt-0.5 text-body-sm text-charcoal">
                {activityLabel[e.activityType]}
                {e.employmentType && ` · ${employmentTypeLabel[e.employmentType]}`}
                {e.province && ` · ${e.province}`}
              </p>
              <p className="mt-0.5 text-body-sm text-steel">
                {formatDate(e.startDate)} – {e.endDate ? formatDate(e.endDate) : 'sekarang'}
                {e.fieldRelevance && ` · ${relevanceLabel[e.fieldRelevance]} dengan bidang studi`}
                {e.salaryRange && ` · ${e.salaryRange.label}`}
              </p>
              <p className="mt-0.5 text-caption text-steel">{sourceLabel[e.source]}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function AddCareerForm({ currentStart, onClose }: { currentStart?: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const set = (k: keyof typeof emptyForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const ranges = useQuery({ queryKey: ['salary-ranges'], queryFn: () => get<{ id: string; label: string }[]>('/master/salary-ranges') });

  const working = form.activityType === 'bekerja' || form.activityType === 'wiraswasta';
  const backdated = !!currentStart && !!form.startDate && form.startDate < currentStart.slice(0, 10);

  const save = useMutation({
    mutationFn: () =>
      post('/alumni/career-entries', {
        activityType: form.activityType,
        organizationName: form.organizationName || undefined,
        position: working ? form.position || undefined : undefined,
        employmentType: form.activityType === 'bekerja' ? form.employmentType || undefined : undefined,
        salaryRangeId: working ? form.salaryRangeId || undefined : undefined,
        fieldRelevance: working ? form.fieldRelevance || undefined : undefined,
        province: form.province || undefined,
        startDate: form.startDate,
        endDate: form.endDate || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['career'] });
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <Card className="mb-8">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
        <div className="sm:col-span-2">
          <Field label="Kegiatan" required>
            {(p) => (
              <Select {...p} value={form.activityType} onChange={set('activityType')}>
                {['bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja'].map((v) => (
                  <option key={v} value={v}>
                    {activityLabel[v]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {form.activityType !== 'mencari_kerja' && (
          <Field label={form.activityType === 'studi_lanjut' ? 'Nama perguruan tinggi' : 'Nama perusahaan atau usaha'} required>
            {(p) => <Input {...p} value={form.organizationName} onChange={set('organizationName')} />}
          </Field>
        )}
        {working && (
          <Field label="Jabatan">
            {(p) => <Input {...p} value={form.position} onChange={set('position')} />}
          </Field>
        )}
        {form.activityType === 'bekerja' && (
          <Field label="Jenis hubungan kerja">
            {(p) => (
              <Select {...p} value={form.employmentType} onChange={set('employmentType')}>
                <option value="">Pilih</option>
                {Object.entries(employmentTypeLabel).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {working && (
          <Field label="Pendapatan per bulan">
            {(p) => (
              <Select {...p} value={form.salaryRangeId} onChange={set('salaryRangeId')}>
                <option value="">Pilih rentang</option>
                {ranges.data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {working && (
          <Field label="Kesesuaian dengan bidang studi">
            {(p) => (
              <Select {...p} value={form.fieldRelevance} onChange={set('fieldRelevance')}>
                <option value="">Pilih</option>
                {Object.entries(relevanceLabel).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <RegionFields withCity={false} province={form.province} onChange={(r) => setForm((f) => ({ ...f, province: r.province }))} />
        <Field label="Tanggal mulai" required>
          {(p) => <Input {...p} type="date" value={form.startDate} onChange={set('startDate')} />}
        </Field>
        <Field label="Tanggal selesai" hint={backdated ? 'Wajib, karena kegiatan ini dimulai sebelum kegiatan Anda saat ini.' : 'Kosongkan bila masih berjalan.'} required={backdated}>
          {(p) => <Input {...p} type="date" value={form.endDate} onChange={set('endDate')} />}
        </Field>
        {save.error && (
          <div className="sm:col-span-2">
            <Notice tone="error">{(save.error as Error).message}</Notice>
          </div>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" busy={save.isPending} disabled={!form.startDate || (backdated && !form.endDate)}>
            Simpan kegiatan
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Batal
          </Button>
        </div>
      </form>
    </Card>
  );
}
