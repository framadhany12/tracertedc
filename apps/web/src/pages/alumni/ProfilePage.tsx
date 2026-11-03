import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { Button, Card, Checkbox, cx, ErrorState, Field, Input, Loading, Meta, Mono, Notice, PageHeader, Textarea } from '../../components/ui';
import { get, post, put } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { AlumniProfile, Skill } from '../../lib/types';
import { DocumentsSection } from './DocumentsSection';

export function ProfilePage() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => get<AlumniProfile>('/alumni/profile') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => get<Skill[]>('/master/skills') });
  const [form, setForm] = useState({ headline: '', summary: '', province: '', city: '', openToWork: false, talentVisible: false, skillIds: [] as string[] });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!profile.data) return;
    const p = profile.data;
    setForm({
      headline: p.headline ?? '',
      summary: p.summary ?? '',
      province: p.province ?? '',
      city: p.city ?? '',
      openToWork: p.openToWork,
      talentVisible: p.talentVisible,
      skillIds: p.skills.map((s) => s.skillId),
    });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () => put<AlumniProfile>('/alumni/profile', form),
    onSuccess: (data) => {
      queryClient.setQueryData(['profile'], data);
      setSaved(true);
    },
  });

  if (profile.isPending) return <Loading what="profil" />;
  if (profile.isError) return <ErrorState error={profile.error} retry={() => profile.refetch()} />;
  const p = profile.data;
  const set = (k: 'headline' | 'summary' | 'province' | 'city') => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };
  const toggleSkill = (id: string) => {
    setSaved(false);
    setForm((f) => ({ ...f, skillIds: f.skillIds.includes(id) ? f.skillIds.filter((s) => s !== id) : [...f.skillIds, id] }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  return (
    <div className="max-w-[960px]">
      <PageHeader eyebrow={`Profil ${p.profileCompleteness}% lengkap`} title="Profil profesional">
        Perusahaan melihat profil ini saat Anda melamar.
      </PageHeader>

      <Card className="mb-6">
        <h2 className="text-h5">Data akademik</h2>
        <p className="mt-1 text-body-sm text-steel">Dari data kampus. Hubungi admin tracer bila ada yang salah.</p>
        <div className="mt-4">
          <Meta
            items={[
              ['NIM', <Mono key="nim">{p.nim}</Mono>],
              ['Program studi', `${p.studyProgram.level} ${p.studyProgram.name}`],
              ['Tanggal lulus', formatDate(p.graduationDate)],
              ['IPK', p.gpa ? Number(p.gpa).toFixed(2) : ''],
              ['Email', p.email],
            ]}
          />
        </div>
      </Card>

      <form className="flex flex-col gap-5" onSubmit={onSubmit}>
        <Field label="Judul singkat" hint="Satu kalimat tentang keahlian utama Anda.">
          {(f) => <Input {...f} value={form.headline} onChange={set('headline')} maxLength={200} placeholder="Contoh: Analis data dengan pengalaman SQL" />}
        </Field>
        <Field label="Ringkasan" hint="Wajib diisi untuk melamar bila Anda belum mengunggah CV.">
          {(f) => <Textarea {...f} value={form.summary} onChange={set('summary')} rows={5} maxLength={5000} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Provinsi domisili">
            {(f) => <Input {...f} value={form.province} onChange={set('province')} />}
          </Field>
          <Field label="Kota domisili">
            {(f) => <Input {...f} value={form.city} onChange={set('city')} />}
          </Field>
        </div>

        <SkillPicker
          skills={skills.data}
          error={skills.isError}
          selected={form.skillIds}
          onToggle={toggleSkill}
          onAdded={(skill) => {
            setSaved(false);
            setForm((f) => ({ ...f, skillIds: f.skillIds.includes(skill.id) ? f.skillIds : [...f.skillIds, skill.id] }));
          }}
        />

        <div className="flex flex-col gap-4 rounded-xl border border-hairline bg-panel p-4">
          <Checkbox
            label="Saya terbuka untuk tawaran kerja"
            checked={form.openToWork}
            onChange={(e) => {
              setSaved(false);
              setForm((f) => ({ ...f, openToWork: e.target.checked }));
            }}
          />
          <Checkbox
            label="Izinkan perusahaan mitra menemukan profil saya"
            hint="Perusahaan melihat nama, prodi, tahun lulus, dan keahlian. Email dan nomor HP tetap tersembunyi sampai Anda melamar atau menerima undangan."
            checked={form.talentVisible}
            onChange={(e) => {
              setSaved(false);
              setForm((f) => ({ ...f, talentVisible: e.target.checked }));
            }}
          />
        </div>

        {save.error && <Notice tone="error">{(save.error as Error).message}</Notice>}
        {saved && <Notice tone="success">Profil tersimpan.</Notice>}
        <div>
          <Button type="submit" busy={save.isPending}>
            Simpan profil
          </Button>
        </div>
      </form>

      <DocumentsSection />
    </div>
  );
}

/**
 * Pilih keahlian dari master, atau tambah sendiri bila belum ada.
 * Kolom yang sama menyaring daftar; nama yang sudah ada dipakai ulang oleh server, jadi tidak ada duplikat.
 */
function SkillPicker({ skills, error, selected, onToggle, onAdded }: { skills?: Skill[]; error: boolean; selected: string[]; onToggle: (id: string) => void; onAdded: (s: Skill) => void }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const name = q.trim().replace(/\s+/g, ' ');
  const add = useMutation({
    mutationFn: () => post<Skill>('/alumni/skills', { name }),
    onSuccess: (skill) => {
      queryClient.setQueryData<Skill[]>(['skills'], (old) => (old?.some((x) => x.id === skill.id) ? old : [...(old ?? []), skill].sort((a, b) => a.name.localeCompare(b.name))));
      onAdded(skill);
      setQ('');
    },
  });
  const all = skills ?? [];
  const chosen = all.filter((x) => selected.includes(x.id));
  const needle = name.toLowerCase();
  const options = all.filter((x) => !selected.includes(x.id) && (!needle || x.name.toLowerCase().includes(needle)));
  const exact = all.find((x) => x.name.toLowerCase() === needle);
  const canAdd = name.length >= 2 && !exact;

  return (
    <fieldset>
      <legend className="text-body-sm font-medium text-ink">Keahlian</legend>
      <p className="mt-1 text-caption text-steel">Pilih minimal satu untuk bisa melamar. Tidak ada di daftar? Ketik lalu tambahkan.</p>
      {error ? (
        <p className="mt-2 text-body-sm text-error">Daftar keahlian tidak bisa dimuat.</p>
      ) : (
        <div className="mt-3 rounded-xl border border-hairline bg-panel p-3">
          {chosen.length > 0 && (
            <ul aria-label="Keahlian terpilih" className="mb-3 flex flex-wrap gap-2">
              {chosen.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => onToggle(x.id)}
                    aria-label={`Hapus keahlian ${x.name}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand-strong pl-3.5 pr-2.5 text-body-sm font-medium text-on-brand lg:min-h-8"
                  >
                    {x.name}
                    <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 4l8 8M12 4 4 12" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <label htmlFor="cari-keahlian" className="sr-only">Cari atau tambah keahlian</label>
            <Input
              id="cari-keahlian"
              placeholder="Cari atau ketik keahlian baru, mis. AutoCAD"
              value={q}
              maxLength={60}
              onChange={(e) => {
                setQ(e.target.value);
                add.reset();
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (exact && !selected.includes(exact.id)) {
                  onToggle(exact.id);
                  setQ('');
                } else if (canAdd) add.mutate();
              }}
            />
            {canAdd && (
              <Button type="button" variant="secondary" busy={add.isPending} onClick={() => add.mutate()} className="shrink-0">
                Tambah “{name.length > 18 ? `${name.slice(0, 18)}…` : name}”
              </Button>
            )}
          </div>
          {add.error && <p className="mt-2 text-caption text-error">{(add.error as Error).message}</p>}
          <div className="mt-3 flex max-h-48 flex-wrap gap-2 overflow-y-auto">
            {options.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={false}
                onClick={() => {
                  onToggle(x.id);
                  setQ('');
                }}
                className={cx('min-h-11 rounded-full border border-hairline bg-canvas px-3.5 text-body-sm text-ink transition-colors hover:border-control hover:bg-surface lg:min-h-8')}
              >
                {x.name}
              </button>
            ))}
            {!options.length && !canAdd && <p className="text-caption text-steel">{needle ? 'Keahlian ini sudah Anda pilih.' : 'Semua keahlian sudah dipilih.'}</p>}
          </div>
        </div>
      )}
    </fieldset>
  );
}
