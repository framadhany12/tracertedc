import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApplicationBadge, isPortalLocked, PortalLocked } from '../../components/status';
import { Badge, Button, ButtonLink, Card, ErrorState, Field, Loading, Meta, Notice, PageHeader, Textarea } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { formatDate, salaryLabel } from '../../lib/format';
import { employmentTypeLabel, workModeLabel } from '../../lib/labels';
import type { AlumniJob } from '../../lib/types';

type JobDetail = Omit<AlumniJob, 'applicationStatus'> & { isOpen: boolean; application: { id: string; status: AlumniJob['applicationStatus'] & string } | null };

export function JobDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [coverLetter, setCoverLetter] = useState('');
  const job = useQuery({ queryKey: ['job', id], queryFn: () => get<JobDetail>(`/alumni/jobs/${id}`) });

  const apply = useMutation({
    mutationFn: () => post(`/alumni/jobs/${id}/apply`, { coverLetter: coverLetter || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['job', id] });
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });

  if (job.isPending) return <Loading what="lowongan" />;
  if (isPortalLocked(job.error)) return <PortalLocked />;
  if (job.isError) return <ErrorState error={job.error} retry={() => job.refetch()} />;

  const j = job.data;
  const applyError = apply.error instanceof ApiError ? apply.error : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,720px)_320px]">
      <div className="min-w-0">
        <Link to="/lowongan" className="inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4">
          Semua lowongan
        </Link>
        <PageHeader eyebrow={j.company.name} title={j.title}>
          {[j.city, workModeLabel[j.workMode], employmentTypeLabel[j.employmentType]].filter(Boolean).join(' · ')}
        </PageHeader>

        <Meta
          items={[
            ['Gaji', salaryLabel(j.salaryMin, j.salaryMax)],
            ['Batas lamaran', formatDate(j.deadline)],
            ['Prodi', j.allStudyPrograms ? 'Semua prodi' : j.studyPrograms.map((p) => `${p.studyProgram.level} ${p.studyProgram.name}`).join(', ')],
            ['IPK minimum', j.minGpa ? Number(j.minGpa).toFixed(2) : 'Tidak ada syarat'],
            ['Kuota', j.quota ? `${j.quota} orang` : 'Tidak dibatasi'],
            ['Keahlian', j.skills.map((s) => s.skill.name).join(', ')],
          ]}
        />

        <h2 className="mt-10 text-h5">Tentang pekerjaan</h2>
        <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{j.description}</p>
        {j.requirements && (
          <>
            <h2 className="mt-8 text-h5">Persyaratan</h2>
            <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{j.requirements}</p>
          </>
        )}
        {j.company.description && (
          <>
            <h2 className="mt-8 text-h5">Tentang {j.company.name}</h2>
            <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{j.company.description}</p>
          </>
        )}
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Card>
          {j.application ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-h5">Lamaran Anda</h2>
                <ApplicationBadge status={j.application.status} />
              </div>
              <p className="text-body-sm text-steel">
                {j.application.status === 'withdrawn'
                  ? 'Anda menarik lamaran ini. Buka halaman lamaran untuk mengaktifkannya kembali (hanya 1 kali kesempatan).'
                  : 'Ikuti perkembangan dan jadwal wawancara di halaman lamaran.'}
              </p>
              <ButtonLink to="/lamaran" variant="secondary">
                Buka lamaran saya
              </ButtonLink>
            </div>
          ) : !j.isOpen ? (
            <p className="text-body-md text-steel">Lowongan ini sudah ditutup.</p>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                apply.mutate();
              }}
            >
              <h2 className="text-h5">Lamar posisi ini</h2>
              {j.fit.matches ? (
                <Badge tone="success">Prodi dan IPK Anda memenuhi syarat</Badge>
              ) : (
                <Notice tone="warn">
                  {!j.fit.programOk ? 'Prodi Anda tidak termasuk yang dicari. ' : ''}
                  {!j.fit.gpaOk ? 'IPK Anda di bawah syarat minimum. ' : ''}
                  Anda tetap boleh melamar; perusahaan yang memutuskan.
                </Notice>
              )}
              <Field label="Surat lamaran" hint="Opsional. Profil dan riwayat karier Anda ikut terkirim.">
                {(p) => <Textarea {...p} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} maxLength={5000} />}
              </Field>
              {applyError && (
                <Notice
                  tone="error"
                  action={applyError.code === 'PROFILE_INCOMPLETE' ? <ButtonLink to="/profil" variant="secondary">Lengkapi profil</ButtonLink> : undefined}
                >
                  {applyError.message}
                </Notice>
              )}
              <Button type="submit" busy={apply.isPending}>
                {apply.isPending ? 'Mengirim lamaran…' : 'Kirim lamaran'}
              </Button>
            </form>
          )}
        </Card>
      </aside>
    </div>
  );
}
