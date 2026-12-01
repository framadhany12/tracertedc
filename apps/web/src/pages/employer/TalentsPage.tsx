import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { IconButton, RowActions } from '../../components/IconButton';
import { CompanyLocked } from '../../components/status';
import { Badge, Button, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Meta, Modal, Notice, PageHeader, Select, TableWrap, Textarea } from '../../components/ui';
import { RegionFields } from '../../components/RegionFields';
import { ApiError, get, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { activityLabel } from '../../lib/labels';
import { WhatsappAction } from '../../components/WhatsappAction';
import { relatedProgramIds, suggestSkills } from '../../lib/skills';
import type { EmployerJob, Skill, StudyProgramRef } from '../../lib/types';

interface Talent {
  id: string;
  name: string;
  graduationYear: number;
  gpa: string | null;
  headline: string | null;
  province: string | null;
  city: string | null;
  openToWork: boolean;
  studyProgram: { name: string; level: string };
  skills: { skill: Skill }[];
  certifications: { name: string; issuer: string | null; category: string; role: string | null }[];
  careerEntries: { activityType: string; position: string | null; organizationName: string | null }[];
  invitations: { jobPostingId: string; status: string }[];
  /** Lamaran alumni ke lowongan perusahaan ini (termasuk yang ditarik). */
  applications: { jobPostingId: string; status: string }[];
  /** Terisi hanya bila alumni sudah melamar ke perusahaan ini atau menerima undangannya. */
  phone: string | null;
  contactUnlocked: boolean;
}

/**
 * Lowongan yang masih bisa dipakai mengundang alumni ini: belum ada lamaran aktif, dan belum pernah diundang
 * kecuali alumni sudah menarik lamarannya (perusahaan tetap boleh mengajak melamar lagi).
 */
function inviteableJobs(t: Talent, jobs: EmployerJob[]) {
  return jobs.filter((j) => {
    const app = t.applications.find((a) => a.jobPostingId === j.id);
    if (app && app.status !== 'withdrawn') return false;
    const inv = t.invitations.find((i) => i.jobPostingId === j.id);
    if (!inv) return true;
    return app?.status === 'withdrawn' && inv.status !== 'sent';
  });
}

const achievementLabel: Record<string, string> = { sertifikasi: 'Sertifikasi', pelatihan: 'Pelatihan', seminar: 'Seminar', organisasi: 'Organisasi' };
const empty = { studyProgramId: '', graduationYearFrom: '', graduationYearTo: '', minGpa: '', province: '', certification: '', openToWork: false, skillIds: [] as string[] };

export function TalentsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(empty);
  const [applied, setApplied] = useState(empty);
  const [skillQuery, setSkillQuery] = useState('');
  const [viewing, setViewing] = useState<Talent | null>(null);
  const [inviting, setInviting] = useState<Talent | null>(null);
  const programs = useQuery({ queryKey: ['study-programs'], queryFn: () => get<StudyProgramRef[]>('/master/study-programs') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => get<Skill[]>('/master/skills') });
  const jobs = useQuery({ queryKey: ['employer-jobs'], queryFn: () => get<EmployerJob[]>('/employer/jobs') });

  const params = new URLSearchParams();
  Object.entries(applied).forEach(([k, v]) => {
    if (Array.isArray(v) ? v.length : v) params.set(k, Array.isArray(v) ? v.join(',') : String(v));
  });
  const talents = useQuery({ queryKey: ['talents', params.toString()], queryFn: () => get<Talent[]>(`/employer/talents?${params}`) });

  if (talents.error instanceof ApiError && talents.error.code === 'COMPANY_NOT_APPROVED') return <CompanyLocked status={user?.companyStatus ?? null} />;
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const openJobs = jobs.data?.filter((j) => j.status === 'published') ?? [];

  return (
    <>
      <PageHeader eyebrow="Rekrutmen" title="Cari talenta">
        Hanya alumni yang mengizinkan profilnya ditemukan dan sudah menyelesaikan tracer study. Email dan nomor HP tetap tersembunyi sampai alumni menerima undangan atau melamar; setelah itu tombol WhatsApp bisa dipakai.
      </PageHeader>

      <form
        className="mb-6 grid gap-4 rounded-xl border border-hairline bg-panel p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(filters);
        }}
      >
        <Field label="Jurusan">
          {(p) => (
            <Select {...p} value={filters.studyProgramId} onChange={set('studyProgramId')}>
              <option value="">Semua jurusan</option>
              {programs.data?.map((x) => <option key={x.id} value={x.id}>{x.level} {x.name}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Lulus dari tahun">{(p) => <Input {...p} type="number" inputMode="numeric" value={filters.graduationYearFrom} onChange={set('graduationYearFrom')} />}</Field>
        <Field label="Sampai tahun">{(p) => <Input {...p} type="number" inputMode="numeric" value={filters.graduationYearTo} onChange={set('graduationYearTo')} />}</Field>
        <Field label="IPK minimum">{(p) => <Input {...p} type="number" step="0.01" min="0" max="4" value={filters.minGpa} onChange={set('minGpa')} />}</Field>
        <RegionFields withCity={false} anyProvinceLabel="Semua provinsi" province={filters.province} onChange={(r) => setFilters((f) => ({ ...f, province: r.province }))} />
        <Field label="Sertifikasi & pengalaman">{(p) => <Input {...p} value={filters.certification} onChange={set('certification')} placeholder="Sertifikasi, pelatihan, atau organisasi" />}</Field>
        <div className="flex items-end sm:col-span-2">
          <Checkbox label="Hanya yang terbuka untuk tawaran kerja" checked={filters.openToWork} onChange={(e) => setFilters((f) => ({ ...f, openToWork: e.target.checked }))} />
        </div>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className="text-body-sm font-medium text-ink">Keahlian (semua harus dimiliki)</legend>
          <p className="mt-1 text-caption text-steel">
            {filters.studyProgramId ? 'Menampilkan keahlian di jurusan prodi terpilih. ' : ''}Ketik untuk mencari keahlian umum atau lintas jurusan.
          </p>
          <div className="mt-2 max-w-sm">
            <label htmlFor="cari-keahlian-talenta" className="sr-only">Cari keahlian</label>
            <Input id="cari-keahlian-talenta" value={skillQuery} placeholder="Cari keahlian, mis. AUTOCAD" onChange={(e) => setSkillQuery(e.target.value.toLocaleUpperCase('id-ID'))} />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              // Keahlian terpilih tetap tampil walau di luar saringan.
              ...(skills.data ?? []).filter((s) => filters.skillIds.includes(s.id)),
              ...suggestSkills(skills.data ?? [], relatedProgramIds(programs.data ?? [], filters.studyProgramId ? [filters.studyProgramId] : []), skillQuery).filter((s) => !filters.skillIds.includes(s.id)),
            ].map((s) => {
              const on = filters.skillIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilters((f) => ({ ...f, skillIds: on ? f.skillIds.filter((x) => x !== s.id) : [...f.skillIds, s.id] }))}
                  className={`min-h-11 rounded-full border px-4 text-body-sm lg:min-h-9 ${on ? 'border-primary bg-primary text-on-primary' : 'border-control text-ink'}`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <Button type="submit">Cari</Button>
          <Button type="button" variant="ghost" onClick={() => { setFilters(empty); setApplied(empty); }}>Hapus filter</Button>
        </div>
      </form>

      {talents.isPending ? (
        <Loading what="talenta" />
      ) : talents.isError ? (
        <ErrorState error={talents.error} retry={() => talents.refetch()} />
      ) : !talents.data.length ? (
        <EmptyState title="Tidak ada alumni yang cocok">Longgarkan filter, misalnya hapus syarat keahlian atau IPK.</EmptyState>
      ) : (
        <>
          <p className="mb-3 text-body-sm text-steel"><span className="font-semibold text-ink">{talents.data.length}</span> alumni ditemukan</p>
          <TableWrap className={talents.isFetching ? 'opacity-70 transition-opacity' : undefined}>
            <table className="data-table min-w-[1040px]">
              <thead>
                <tr>
                  <th>Alumni</th>
                  <th>Jurusan</th>
                  <th className="text-right">Lulus</th>
                  <th className="text-right">IPK</th>
                  <th>Domisili</th>
                  <th>Keahlian</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {talents.data.map((t) => {
                  const available = inviteableJobs(t, openJobs);
                  const withdrew = t.applications.some((a) => a.status === 'withdrawn');
                  return (
                    <tr key={t.id}>
                      <th scope="row" className="font-normal">
                        <span className="block font-medium text-ink">{t.name}</span>
                        {t.headline && <span className="block max-w-[260px] truncate text-caption text-steel">{t.headline}</span>}
                      </th>
                      <td className="text-charcoal">{t.studyProgram.level} {t.studyProgram.name}</td>
                      <td className="text-right tabular-nums">{t.graduationYear}</td>
                      <td className="text-right tabular-nums">{t.gpa ? Number(t.gpa).toFixed(2) : '—'}</td>
                      <td className="text-charcoal">{[t.city, t.province].filter(Boolean).join(', ') || '—'}</td>
                      <td>
                        <div className="flex max-w-[240px] flex-wrap gap-1">
                          {t.skills.slice(0, 3).map((s) => <Badge key={s.skill.id}>{s.skill.name}</Badge>)}
                          {t.skills.length > 3 && <span className="text-caption text-steel">+{t.skills.length - 3}</span>}
                          {!t.skills.length && <span className="text-steel">—</span>}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {t.openToWork && <Badge tone="success">Terbuka</Badge>}
                          {t.invitations.length > 0 && <Badge tone="info">Diundang</Badge>}
                          {withdrew && <Badge tone="warn">Menarik lamaran</Badge>}
                          {!t.openToWork && !t.invitations.length && !withdrew && <span className="text-steel">—</span>}
                        </div>
                      </td>
                      <td className="text-right">
                        <RowActions>
                          <WhatsappAction
                            name={t.name}
                            phone={t.phone}
                            message={`Halo ${t.name}, kami menemukan profil Anda di portal karier alumni dan ingin berdiskusi tentang peluang kerja.`}
                            unavailableLabel={t.contactUnlocked ? undefined : 'Nomor WhatsApp terbuka setelah alumni melamar atau menerima undangan Anda'}
                          />
                          <IconButton icon="eye" label="Lihat profil" onClick={() => setViewing(t)} />
                          <IconButton
                            icon="send"
                            label={available.length ? 'Undang ke lowongan' : openJobs.length ? 'Sudah diundang atau melamar di semua lowongan tayang' : 'Tayangkan lowongan dulu untuk mengundang'}
                            tone="primary"
                            disabled={!available.length}
                            onClick={() => setInviting(t)}
                          />
                        </RowActions>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
          {!openJobs.length && <p className="mt-3 text-caption text-steel">Tombol Undang aktif setelah Anda punya lowongan yang tayang.</p>}
        </>
      )}

      <TalentProfile talent={viewing} onClose={() => setViewing(null)} onInvite={(t) => { setViewing(null); setInviting(t); }} canInvite={!!viewing && inviteableJobs(viewing, openJobs).length > 0} />
      <InviteModal talent={inviting} jobs={openJobs} onClose={() => setInviting(null)} />
    </>
  );
}

function TalentProfile({ talent: t, onClose, onInvite, canInvite }: { talent: Talent | null; onClose: () => void; onInvite: (t: Talent) => void; canInvite: boolean }) {
  const current = t?.careerEntries[0];
  return (
    <Modal
      open={!!t}
      onClose={onClose}
      size="lg"
      title={t?.name ?? 'Profil alumni'}
      description={t && `${t.studyProgram.level} ${t.studyProgram.name} · lulus ${t.graduationYear}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Tutup</Button>
          {t && <Button disabled={!canInvite} onClick={() => onInvite(t)}>Undang melamar</Button>}
        </>
      }
    >
      {t && (
        <div className="flex flex-col gap-5">
          {t.headline && <p className="text-body-md text-charcoal">{t.headline}</p>}
          <Meta
            items={[
              ['IPK', t.gpa ? Number(t.gpa).toFixed(2) : ''],
              ['Domisili', [t.city, t.province].filter(Boolean).join(', ')],
              ['Kegiatan saat ini', current ? [current.position, current.organizationName ?? activityLabel[current.activityType]].filter(Boolean).join(' · ') : ''],
              ['Terbuka untuk tawaran', t.openToWork ? 'Ya' : 'Tidak'],
            ]}
          />
          <section>
            <h3 className="eyebrow mb-2">Keahlian</h3>
            {t.skills.length ? <div className="flex flex-wrap gap-1.5">{t.skills.map((s) => <Badge key={s.skill.id}>{s.skill.name}</Badge>)}</div> : <p className="text-body-sm text-steel">Belum diisi.</p>}
          </section>
          <section>
            <h3 className="eyebrow mb-2">Sertifikasi & pengalaman</h3>
            {t.certifications.length ? (
              <ul className="flex flex-col gap-1 text-body-sm text-charcoal">
                {t.certifications.map((c, i) => (
                  <li key={i}>
                    <span className="text-steel">{achievementLabel[c.category] ?? 'Sertifikasi'}: </span>
                    {c.name}
                    {(c.category === 'organisasi' ? c.role : c.issuer) && <span className="text-steel"> · {c.category === 'organisasi' ? c.role : c.issuer}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-steel">Belum ada.</p>
            )}
          </section>
          <p className="text-caption text-steel">Email dan nomor HP tersembunyi sampai alumni menerima undangan atau melamar.</p>
        </div>
      )}
    </Modal>
  );
}

function InviteModal({ talent: t, jobs, onClose }: { talent: Talent | null; jobs: EmployerJob[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [jobId, setJobId] = useState('');
  const [message, setMessage] = useState('');
  const invite = useMutation({
    mutationFn: () => post(`/employer/talents/${t!.id}/invite`, { jobPostingId: jobId, message: message || undefined }),
    onSuccess: () => {
      close();
      queryClient.invalidateQueries({ queryKey: ['talents'] });
    },
  });
  const close = () => {
    setJobId('');
    setMessage('');
    invite.reset();
    onClose();
  };
  const available = t ? inviteableJobs(t, jobs) : [];
  const withdrawnHere = new Set(t?.applications.filter((a) => a.status === 'withdrawn').map((a) => a.jobPostingId) ?? []);
  return (
    <Modal
      open={!!t}
      onClose={close}
      title={t ? `Undang ${t.name}` : 'Undang'}
      description="Alumni mendapat notifikasi dan bisa langsung melamar dari undangan ini."
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button busy={invite.isPending} disabled={!jobId} onClick={() => invite.mutate()}>Kirim undangan</Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          invite.mutate();
        }}
      >
        <Field label="Lowongan" required>
          {(p) => (
            <Select {...p} value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">{available.length ? 'Pilih lowongan' : 'Sudah diundang atau melamar di semua lowongan tayang'}</option>
              {available.map((j) => <option key={j.id} value={j.id}>{j.title}{withdrawnHere.has(j.id) ? ' (pernah menarik lamaran)' : ''}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Pesan untuk alumni">{(p) => <Textarea {...p} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} />}</Field>
        {withdrawnHere.has(jobId) && (
          <Notice tone="info">Alumni ini pernah menarik lamarannya untuk lowongan ini. Jika menerima undangan, lamarannya aktif kembali dan seleksi dimulai dari awal.</Notice>
        )}
        {invite.error && <Notice tone="error">{(invite.error as Error).message}</Notice>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
