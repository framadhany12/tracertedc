import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, PageHeader, Select, Textarea } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { isoDate } from '../../lib/format';
import { employmentTypeLabel, workModeLabel } from '../../lib/labels';
import type { Job, Skill, StudyProgramRef } from '../../lib/types';

const initial = {
  title: '',
  description: '',
  requirements: '',
  employmentType: 'full_time',
  workMode: 'onsite',
  city: '',
  province: '',
  salaryMin: '',
  salaryMax: '',
  showSalary: true,
  minGpa: '',
  allStudyPrograms: true,
  studyProgramIds: [] as string[],
  skillIds: [] as string[],
  quota: '',
  deadline: '',
};

export function JobFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const job = useQuery({ queryKey: ['employer-job', id], queryFn: () => get<Job & { _count: { applications: number } }>(`/employer/jobs/${id}`), enabled: editing });
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => get<Skill[]>('/master/skills') });

  useEffect(() => {
    if (!job.data) return;
    const j = job.data;
    setForm({
      title: j.title,
      description: j.description,
      requirements: j.requirements ?? '',
      employmentType: j.employmentType,
      workMode: j.workMode,
      city: j.city ?? '',
      province: j.province ?? '',
      salaryMin: j.salaryMin ?? '',
      salaryMax: j.salaryMax ?? '',
      showSalary: j.showSalary,
      minGpa: j.minGpa ? String(Number(j.minGpa)) : '',
      allStudyPrograms: j.allStudyPrograms,
      studyProgramIds: j.studyPrograms.map((p) => p.studyProgramId),
      skillIds: j.skills.map((s) => s.skillId),
      quota: j.quota ? String(j.quota) : '',
      deadline: isoDate(j.deadline),
    });
  }, [job.data]);

  const save = useMutation({
    mutationFn: (publish: boolean) => {
      const body = {
        ...form,
        requirements: form.requirements || undefined,
        city: form.city || undefined,
        province: form.province || undefined,
        salaryMin: form.salaryMin || null,
        salaryMax: form.salaryMax || null,
        minGpa: form.minGpa ? Number(form.minGpa) : null,
        quota: form.quota ? Number(form.quota) : null,
        studyProgramIds: form.allStudyPrograms ? [] : form.studyProgramIds,
      };
      return (editing ? put<Job>(`/employer/jobs/${id}`, body) : post<Job>('/employer/jobs', body)).then(async (saved) => {
        if (publish && saved.status !== 'published') await post(`/employer/jobs/${saved.id}/publish`);
        return saved;
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employer-jobs'] });
      navigate('/rekrutmen');
    },
  });

  if (editing && job.isPending) return <Loading what="lowongan" />;
  if (job.isError) return <ErrorState error={job.error} retry={() => job.refetch()} />;

  const locked = editing && (job.data?._count.applications ?? 0) > 0;
  const set = (k: keyof typeof initial) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (k: 'studyProgramIds' | 'skillIds', value: string) =>
    setForm((f) => ({ ...f, [k]: f[k].includes(value) ? f[k].filter((x) => x !== value) : [...f[k], value] }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate(false);
  }

  return (
    <div className="max-w-[960px]">
      <Link to="/rekrutmen" className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">
        Kembali ke lowongan
      </Link>
      <PageHeader eyebrow="Rekrutmen" title={editing ? 'Ubah lowongan' : 'Pasang lowongan'} />

      {locked && (
        <div className="mb-6">
          <Notice tone="info">Lowongan ini sudah punya pelamar. Prodi dan IPK minimum terkunci; deskripsi dan deadline masih bisa diubah.</Notice>
        </div>
      )}

      <form className="flex flex-col gap-5" onSubmit={onSubmit}>
        <Field label="Judul posisi" required>
          {(p) => <Input {...p} value={form.title} onChange={set('title')} maxLength={200} />}
        </Field>
        <Field label="Deskripsi pekerjaan" hint="Minimal 20 karakter. Jelaskan tanggung jawab sehari-hari." required>
          {(p) => <Textarea {...p} value={form.description} onChange={set('description')} rows={6} />}
        </Field>
        <Field label="Persyaratan">
          {(p) => <Textarea {...p} value={form.requirements} onChange={set('requirements')} rows={4} />}
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Jenis kerja" required>
            {(p) => (
              <Select {...p} value={form.employmentType} onChange={set('employmentType')}>
                {Object.entries(employmentTypeLabel).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Mode kerja">
            {(p) => (
              <Select {...p} value={form.workMode} onChange={set('workMode')}>
                {Object.entries(workModeLabel).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Kota">{(p) => <Input {...p} value={form.city} onChange={set('city')} />}</Field>
          <Field label="Provinsi">{(p) => <Input {...p} value={form.province} onChange={set('province')} />}</Field>
          <Field label="Gaji minimum (Rp/bulan)">{(p) => <Input {...p} inputMode="numeric" value={form.salaryMin} onChange={set('salaryMin')} />}</Field>
          <Field label="Gaji maksimum (Rp/bulan)">{(p) => <Input {...p} inputMode="numeric" value={form.salaryMax} onChange={set('salaryMax')} />}</Field>
        </div>
        <Checkbox label="Tampilkan gaji ke pelamar" checked={form.showSalary} onChange={(e) => setForm((f) => ({ ...f, showSalary: e.target.checked }))} />

        <Card className="flex flex-col gap-4">
          <h2 className="text-h5">Kualifikasi</h2>
          <Field label="IPK minimum" hint="Kosongkan bila tidak ada syarat. Alumni di bawah syarat tetap boleh melamar dengan peringatan.">
            {(p) => <Input {...p} type="number" step="0.01" min="0" max="4" value={form.minGpa} onChange={set('minGpa')} disabled={locked} />}
          </Field>
          <Checkbox
            label="Terbuka untuk semua prodi"
            checked={form.allStudyPrograms}
            disabled={locked}
            onChange={(e) => setForm((f) => ({ ...f, allStudyPrograms: e.target.checked }))}
          />
          {!form.allStudyPrograms && (
            <fieldset disabled={locked}>
              <legend className="text-body-sm font-medium text-ink">Prodi yang dicari</legend>
              <div className="mt-3 flex flex-col gap-3">
                {programs.data?.map((p) => (
                  <Checkbox
                    key={p.id}
                    label={`${p.level} ${p.name}`}
                    checked={form.studyProgramIds.includes(p.id)}
                    onChange={() => toggle('studyProgramIds', p.id)}
                  />
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend className="text-body-sm font-medium text-ink">Keahlian</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {skills.data?.map((s) => {
                const on = form.skillIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle('skillIds', s.id)}
                    className={`min-h-11 rounded-full border px-4 text-body-sm lg:min-h-9 ${on ? 'border-primary bg-primary text-on-primary' : 'border-control text-ink'}`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </Card>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Batas lamaran" required>
            {(p) => <Input {...p} type="date" value={form.deadline} onChange={set('deadline')} min={isoDate(new Date())} />}
          </Field>
          <Field label="Kuota" hint="Lowongan tutup otomatis saat jumlah diterima mencapai kuota.">
            {(p) => <Input {...p} type="number" min="1" value={form.quota} onChange={set('quota')} />}
          </Field>
        </div>

        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        <div className="flex flex-wrap gap-2">
          {(!editing || job.data?.status !== 'published') && (
            <Button type="button" busy={save.isPending} disabled={!form.title || !form.deadline} onClick={() => save.mutate(true)}>
              Simpan & tayangkan
            </Button>
          )}
          <Button type="submit" variant="secondary" busy={save.isPending} disabled={!form.title || !form.deadline}>
            {editing && job.data?.status === 'published' ? 'Simpan perubahan' : 'Simpan sebagai draf'}
          </Button>
        </div>
      </form>
    </div>
  );
}
