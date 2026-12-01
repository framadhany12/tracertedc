import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MoneyInput } from '../../components/MoneyInput';
import { SkillPicker } from '../../components/SkillPicker';
import { Button, Card, Checkbox, ErrorState, Field, Input, Loading, Notice, PageHeader, Select, Textarea } from '../../components/ui';
import { RegionFields } from '../../components/RegionFields';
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

/** Dipakai perusahaan (/employer/jobs) dan super admin yang memasang loker atas nama perusahaan (/admin/jobs). */
export function JobFormPage({ admin = false }: { admin?: boolean }) {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const base = admin ? '/admin/jobs' : '/employer/jobs';
  const backTo = admin ? '/super/loker' : '/rekrutmen';
  const [form, setForm] = useState(initial);
  const [companyId, setCompanyId] = useState('');
  const job = useQuery({ queryKey: [admin ? 'admin-job' : 'employer-job', id], queryFn: () => get<Job & { _count: { applications: number } }>(`${base}/${id}`), enabled: editing });
  const companies = useQuery({
    queryKey: ['admin-job-companies'],
    queryFn: () => get<{ id: string; name: string }[]>('/admin/jobs/companies'),
    enabled: admin && !editing,
  });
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
      const createBody = admin ? { ...body, companyId } : body;
      return (editing ? put<Job>(`${base}/${id}`, body) : post<Job>(base, createBody)).then(async (saved) => {
        // Perusahaan: "publish" berarti mengajukan verifikasi; yang sudah menunggu tidak perlu diajukan lagi.
        if (publish && saved.status !== 'published' && saved.status !== 'pending') await post(`${base}/${saved.id}/publish`);
        return saved;
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [admin ? 'admin-jobs' : 'employer-jobs'] });
      navigate(backTo);
    },
  });

  if (editing && job.isPending) return <Loading what="lowongan" />;
  if (job.isError) return <ErrorState error={job.error} retry={() => job.refetch()} />;

  const locked = editing && (job.data?._count.applications ?? 0) > 0;
  const status = editing ? job.data?.status : undefined;
  const set = (k: keyof typeof initial) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (k: 'studyProgramIds' | 'skillIds', value: string) =>
    setForm((f) => ({ ...f, [k]: f[k].includes(value) ? f[k].filter((x) => x !== value) : [...f[k], value] }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate(false);
  }

  return (
    <div className="max-w-[960px]">
      <Link to={backTo} className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">
        Kembali ke lowongan
      </Link>
      <PageHeader eyebrow={admin ? 'Loker & rekrutmen' : 'Rekrutmen'} title={editing ? 'Ubah lowongan' : 'Pasang lowongan'}>
        {admin && editing && job.data ? `Atas nama ${job.data.company.name}.` : undefined}
        {!admin && !editing ? 'Lowongan tayang setelah diverifikasi admin kampus. Simpan sebagai draf dulu bila belum siap diajukan.' : undefined}
      </PageHeader>

      {!admin && status === 'rejected' && (
        <div className="mb-6">
          <Notice tone="error" title="Lowongan belum disetujui admin">
            {job.data?.reviewNote ?? 'Admin tidak menyertakan alasan.'} Perbaiki isian di bawah, lalu ajukan ulang.
          </Notice>
        </div>
      )}
      {!admin && status === 'pending' && (
        <div className="mb-6">
          <Notice tone="warn" title="Menunggu verifikasi admin">Lowongan belum tayang. Perubahan yang Anda simpan ikut ditinjau admin.</Notice>
        </div>
      )}
      {!admin && status === 'published' && (
        <div className="mb-6">
          <Notice tone="info" title="Lowongan sedang tayang">
            Mengubah isi lowongan (judul, deskripsi, persyaratan, gaji, prodi, keahlian, lokasi) membuatnya disembunyikan sampai admin memverifikasi ulang. Batas lamaran, kuota, dan pilihan tampil-gaji langsung berlaku.
          </Notice>
        </div>
      )}

      {locked && (
        <div className="mb-6">
          <Notice tone="info">Lowongan ini sudah punya pelamar. Prodi dan IPK minimum terkunci; deskripsi dan deadline masih bisa diubah.</Notice>
        </div>
      )}

      <form className="flex flex-col gap-5" onSubmit={onSubmit}>
        {admin && !editing && (
          <Field label="Perusahaan" hint="Hanya perusahaan terverifikasi. Pelamar dikelola oleh akun perusahaan tersebut." required>
            {(p) => (
              <Select {...p} value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="" disabled>{companies.isPending ? 'Memuat perusahaan…' : 'Pilih perusahaan'}</option>
                {companies.data?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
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
          <RegionFields province={form.province} city={form.city} onChange={(r) => setForm((f) => ({ ...f, ...r }))} />
          <Field label="Gaji minimum per bulan">{(p) => <MoneyInput {...p} placeholder="5.000.000" value={form.salaryMin} onValueChange={(v) => setForm((f) => ({ ...f, salaryMin: v }))} />}</Field>
          <Field label="Gaji maksimum per bulan">{(p) => <MoneyInput {...p} placeholder="8.000.000" value={form.salaryMax} onValueChange={(v) => setForm((f) => ({ ...f, salaryMax: v }))} />}</Field>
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
          <SkillPicker
            options={skills.data ?? []}
            selected={form.skillIds}
            onChange={(ids) => setForm((f) => ({ ...f, skillIds: ids }))}
            createPath={`${base}/skills`}
            programs={programs.data}
            contextProgramIds={form.allStudyPrograms ? [] : form.studyProgramIds}
          />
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
          {(!editing || (status !== 'published' && status !== 'pending')) && (
            <Button type="button" busy={save.isPending} disabled={!form.title || !form.deadline || (admin && !editing && !companyId)} onClick={() => save.mutate(true)}>
              {admin ? 'Simpan & tayangkan' : status === 'rejected' ? 'Simpan & ajukan ulang' : 'Simpan & ajukan verifikasi'}
            </Button>
          )}
          <Button type="submit" variant="secondary" busy={save.isPending} disabled={!form.title || !form.deadline || (admin && !editing && !companyId)}>
            {status === 'published' || status === 'pending' ? 'Simpan perubahan' : 'Simpan sebagai draf'}
          </Button>
        </div>
      </form>
    </div>
  );
}
