import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { IconAnchor, IconButton, RowActions } from '../../components/IconButton';
import { PartnerInfoNotice } from '../../components/PartnerInfoNotice';
import { CountStat } from '../../components/stats/StatParts';
import { Badge, Button, cx, EmptyState, ErrorState, Loading, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap } from '../../components/ui';
import { download, get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, formatDateTime } from '../../lib/format';
import { employmentTypeLabel, seminarModeLabel, workModeLabel } from '../../lib/labels';

interface ProgramJob {
  id: string;
  title: string;
  employmentType: string;
  workMode: string;
  city: string | null;
  deadline: string;
  status: string;
  isOpen: boolean;
  company: { name: string; industry: string | null; city: string | null };
  allStudyPrograms: boolean;
  studyPrograms: { id: string; name: string; level: string }[];
  applicants: number;
  hired: number;
}

interface ProgramSeminar {
  id: string;
  title: string;
  speaker: string | null;
  startsAt: string;
  endsAt: string | null;
  mode: string;
  location: string | null;
  quota: number | null;
  company: { name: string } | null;
  phase: 'upcoming' | 'ongoing' | 'completed';
  registered: number;
  registeredFromScope: number;
}

function Pills<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string, number][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto">
      {options.map(([v, text, count]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(value === v))}
        >
          {text}
          <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(value === v))}>{count}</span>
        </button>
      ))}
    </div>
  );
}

type Format = 'xlsx' | 'pdf';

/** Ekspor peserta (pelamar / pendaftar seminar) alumni prodi; tanpa id = semua. */
function useParticipantExport(kind: 'jobs' | 'seminars') {
  const path = kind === 'jobs' ? '/admin/career/jobs/applicants/export' : '/admin/career/seminars/participants/export';
  const base = kind === 'jobs' ? 'pelamar-lowongan' : 'peserta-seminar';
  return useMutation({
    mutationFn: ({ id, format }: { id?: string; format: Format }) =>
      download(`${path}?format=${format}${id ? `&id=${id}` : ''}`, `${base}${id ? `-${id}` : '-prodi'}.${format}`),
  });
}

/** Salin tautan publik; label tooltip berubah sebentar menjadi "Tautan disalin". */
function useCopyLink() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, path: string) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Salin tautan ini:', url);
    }
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
  };
  return { copied, copy };
}

/**
 * Tautan langsung ke lowongan/seminar di halaman publik: alamat lengkap yang bisa diklik (tab baru)
 * dan tombol salin untuk dibagikan ke mahasiswa & alumni.
 */
function DirectLink({ path, copied, onCopy, label }: { path: string; copied: boolean; onCopy: () => void; label: string }) {
  return (
    <div className="flex items-center gap-0.5">
      <IconAnchor href={path} icon="external" label={label} />
      <IconButton icon="link" label={copied ? 'Tautan disalin' : 'Salin tautan'} tone={copied ? 'primary' : 'neutral'} onClick={onCopy} />
    </div>
  );
}

function ExportAllButtons({ label, busy, disabled, onExport }: { label: string; busy: Format | null; disabled: boolean; onExport: (f: Format) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" busy={busy === 'xlsx'} disabled={disabled} onClick={() => onExport('xlsx')}>{label} (Excel)</Button>
      <Button busy={busy === 'pdf'} disabled={disabled} onClick={() => onExport('pdf')}>{label} (PDF)</Button>
    </div>
  );
}

const scopeNote = (univ: boolean) => (univ ? 'Menampilkan semua program studi.' : 'Hanya yang relevan dengan program studi dalam cakupan Anda.');

/** Lowongan & rekrutmen yang terbuka untuk prodi dalam cakupan admin, beserta pelamar dari prodi tersebut. */
export function ProgramJobsPage() {
  const { user } = useAuth();
  const univ = user?.adminScope === 'universitas';
  const query = useQuery({ queryKey: ['career-jobs'], queryFn: () => get<ProgramJob[]>('/admin/career/jobs') });
  const exporter = useParticipantExport('jobs');
  const { copied, copy } = useCopyLink();
  const busyAll = exporter.isPending && !exporter.variables?.id ? exporter.variables?.format ?? null : null;
  const [filter, setFilter] = useState<'buka' | 'tutup' | 'semua'>('buka');
  const [q, setQ] = useState('');
  const all = useMemo(() => query.data ?? [], [query.data]);
  const rows = all.filter(
    (j) =>
      (filter === 'semua' || (filter === 'buka') === j.isOpen) &&
      (!q.trim() || `${j.title} ${j.company.name} ${j.company.industry ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())),
  );

  return (
    <>
      <PageHeader
        eyebrow="Karier"
        title="Lowongan & rekrutmen"
        actions={
          <ExportAllButtons
            label="Ekspor semua pelamar"
            busy={busyAll}
            disabled={!all.some((j) => j.applicants > 0)}
            onExport={(format) => exporter.mutate({ format })}
          />
        }
      >
        Lowongan dari perusahaan mitra yang terbuka untuk lulusan prodi Anda (termasuk yang terbuka untuk semua prodi). {scopeNote(univ)} Jumlah pelamar dihitung dari alumni prodi dalam cakupan.
      </PageHeader>
      <PartnerInfoNotice className="mb-6" />
      {exporter.error && <div className="mb-4"><Notice tone="error">{(exporter.error as Error).message}</Notice></div>}

      {query.isPending ? (
        <Loading what="lowongan" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <CountStat variant="tile" value={all.filter((j) => j.isOpen).length} label="Lowongan dibuka" tone="brand" />
            <CountStat variant="tile" value={new Set(all.filter((j) => j.isOpen).map((j) => j.company.name)).size} label="Perusahaan merekrut" />
            <CountStat variant="tile" value={all.reduce((t, j) => t + j.applicants, 0)} label="Pelamar dari prodi" />
            <CountStat variant="tile" value={all.reduce((t, j) => t + j.hired, 0)} label="Diterima bekerja" />
          </div>

          <div className="mb-3 mt-6 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center lg:justify-between">
            <Pills
              label="Filter lowongan"
              value={filter}
              onChange={setFilter}
              options={[
                ['buka', 'Dibuka', all.filter((j) => j.isOpen).length],
                ['tutup', 'Ditutup', all.filter((j) => !j.isOpen).length],
                ['semua', 'Semua', all.length],
              ]}
            />
            <div className="lg:w-80">
              <label htmlFor="cari-lowongan-prodi" className="sr-only">Cari lowongan</label>
              <SearchInput id="cari-lowongan-prodi" placeholder="Cari posisi, perusahaan, atau bidang" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>

          {!rows.length ? (
            <EmptyState title={filter === 'buka' ? 'Belum ada lowongan yang dibuka untuk prodi Anda' : 'Tidak ada lowongan yang cocok'} />
          ) : (
            <TableWrap>
              <table className="data-table min-w-[1180px]">
                <thead>
                  <tr>
                    <th>Posisi</th>
                    <th>Perusahaan</th>
                    <th>Untuk lulusan</th>
                    <th>Batas lamaran</th>
                    <th className="text-right">Pelamar prodi</th>
                    <th className="text-right">Diterima</th>
                    <th>Status</th>
                    <th>Link</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((j) => (
                    <tr key={j.id}>
                      <th scope="row" className="font-normal">
                        <span className="block font-medium text-ink">{j.title}</span>
                        <span className="block text-caption text-steel">{[employmentTypeLabel[j.employmentType], workModeLabel[j.workMode], j.city].filter(Boolean).join(' · ')}</span>
                      </th>
                      <td>
                        <span className="block text-ink">{j.company.name}</span>
                        <span className="block text-caption text-steel">{[j.company.industry, j.company.city].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="max-w-[240px] text-charcoal">{j.allStudyPrograms ? 'Semua prodi' : j.studyPrograms.map((p) => `${p.level} ${p.name}`).join(', ')}</td>
                      <td className="whitespace-nowrap">{formatDate(j.deadline)}</td>
                      <td className="text-right tabular-nums">{j.applicants}</td>
                      <td className="text-right tabular-nums">{j.hired}</td>
                      <td>{j.isOpen ? <Badge tone="success">Dibuka</Badge> : <Badge>Ditutup</Badge>}</td>
                      <td>
                        {j.isOpen ? (
                          <DirectLink label="Buka lowongan di halaman Loker" path={`/loker#loker-${j.id}`} copied={copied === j.id} onCopy={() => copy(j.id, `/loker#loker-${j.id}`)} />
                        ) : (
                          <span className="text-caption text-steel">Tidak tayang</span>
                        )}
                      </td>
                      <td className="text-right">
                        <RowActions>
                          <IconButton
                            icon="table"
                            label={j.applicants ? 'Ekspor pelamar prodi (Excel)' : 'Belum ada pelamar dari prodi'}
                            disabled={!j.applicants}
                            busy={exporter.isPending && exporter.variables?.id === j.id && exporter.variables.format === 'xlsx'}
                            onClick={() => exporter.mutate({ id: j.id, format: 'xlsx' })}
                          />
                          <IconButton
                            icon="file"
                            label={j.applicants ? 'Ekspor pelamar prodi (PDF)' : 'Belum ada pelamar dari prodi'}
                            disabled={!j.applicants}
                            busy={exporter.isPending && exporter.variables?.id === j.id && exporter.variables.format === 'pdf'}
                            onClick={() => exporter.mutate({ id: j.id, format: 'pdf' })}
                          />
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </>
      )}
    </>
  );
}

const phaseLabel = { upcoming: 'Akan datang', ongoing: 'Berlangsung', completed: 'Terlaksana' } as const;
const phaseTone = { upcoming: 'success', ongoing: 'info', completed: 'neutral' } as const;

/** Informasi seminar yang tayang, dengan jumlah pendaftar dari alumni prodi dalam cakupan. */
export function ProgramSeminarsPage() {
  const { user } = useAuth();
  const univ = user?.adminScope === 'universitas';
  const query = useQuery({ queryKey: ['career-seminars'], queryFn: () => get<ProgramSeminar[]>('/admin/career/seminars') });
  const exporter = useParticipantExport('seminars');
  const { copied, copy } = useCopyLink();
  const busyAll = exporter.isPending && !exporter.variables?.id ? exporter.variables?.format ?? null : null;
  const [filter, setFilter] = useState<'mendatang' | 'terlaksana' | 'semua'>('mendatang');
  const all = useMemo(() => query.data ?? [], [query.data]);
  const upcoming = all.filter((s) => s.phase !== 'completed');
  const rows = filter === 'semua' ? all : filter === 'mendatang' ? [...upcoming].reverse() : all.filter((s) => s.phase === 'completed');

  return (
    <>
      <PageHeader
        eyebrow="Karier"
        title="Seminar"
        actions={
          <ExportAllButtons
            label="Ekspor semua peserta"
            busy={busyAll}
            disabled={!all.some((x) => x.registeredFromScope > 0)}
            onExport={(format) => exporter.mutate({ format })}
          />
        }
      >
        Seminar yang tayang di portal, dari kampus maupun perusahaan mitra. {scopeNote(univ)} Kolom "Alumni prodi" menghitung pendaftar yang merupakan alumni prodi dalam cakupan Anda.
      </PageHeader>
      <PartnerInfoNotice className="mb-6" />
      {exporter.error && <div className="mb-4"><Notice tone="error">{(exporter.error as Error).message}</Notice></div>}

      {query.isPending ? (
        <Loading what="seminar" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <CountStat variant="tile" value={upcoming.length} label="Seminar akan datang" tone="brand" />
            <CountStat variant="tile" value={all.length - upcoming.length} label="Telah terlaksana" />
            <CountStat variant="tile" value={all.reduce((t, s) => t + s.registeredFromScope, 0)} label="Pendaftaran alumni prodi" />
          </div>

          <div className="mb-3 mt-6 rounded-xl border border-hairline bg-panel p-3">
            <Pills
              label="Filter seminar"
              value={filter}
              onChange={setFilter}
              options={[
                ['mendatang', 'Akan datang', upcoming.length],
                ['terlaksana', 'Terlaksana', all.length - upcoming.length],
                ['semua', 'Semua', all.length],
              ]}
            />
          </div>

          {!rows.length ? (
            <EmptyState title={filter === 'mendatang' ? 'Belum ada seminar terjadwal' : 'Tidak ada seminar'} />
          ) : (
            <TableWrap>
              <table className="data-table min-w-[1120px]">
                <thead>
                  <tr>
                    <th>Seminar</th>
                    <th>Waktu</th>
                    <th>Tempat</th>
                    <th>Penyelenggara</th>
                    <th className="text-right">Pendaftar</th>
                    <th className="text-right">Alumni prodi</th>
                    <th>Status</th>
                    <th>Link</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className="font-normal">
                        <span className="block font-medium text-ink">{s.title}</span>
                        {s.speaker && <span className="block text-caption text-steel">{s.speaker}</span>}
                      </th>
                      <td className="whitespace-nowrap">{formatDateTime(s.startsAt)}</td>
                      <td className="max-w-[200px] text-charcoal">{seminarModeLabel[s.mode]}{s.location ? ` · ${s.location}` : ''}</td>
                      <td>{s.company?.name ?? 'Kampus'}</td>
                      <td className="text-right tabular-nums">{s.registered}{s.quota ? ` / ${s.quota}` : ''}</td>
                      <td className="text-right tabular-nums font-medium text-ink">{s.registeredFromScope}</td>
                      <td><Badge tone={phaseTone[s.phase]}>{phaseLabel[s.phase]}</Badge></td>
                      <td>
                        <DirectLink label="Buka seminar di halaman Seminar" path={`/seminar#seminar-${s.id}`} copied={copied === s.id} onCopy={() => copy(s.id, `/seminar#seminar-${s.id}`)} />
                      </td>
                      <td className="text-right">
                        <RowActions>
                          <IconButton
                            icon="table"
                            label={s.registeredFromScope ? 'Ekspor peserta alumni prodi (Excel)' : 'Belum ada peserta dari prodi'}
                            disabled={!s.registeredFromScope}
                            busy={exporter.isPending && exporter.variables?.id === s.id && exporter.variables.format === 'xlsx'}
                            onClick={() => exporter.mutate({ id: s.id, format: 'xlsx' })}
                          />
                          <IconButton
                            icon="file"
                            label={s.registeredFromScope ? 'Ekspor peserta alumni prodi (PDF)' : 'Belum ada peserta dari prodi'}
                            disabled={!s.registeredFromScope}
                            busy={exporter.isPending && exporter.variables?.id === s.id && exporter.variables.format === 'pdf'}
                            onClick={() => exporter.mutate({ id: s.id, format: 'pdf' })}
                          />
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </>
      )}
    </>
  );
}
