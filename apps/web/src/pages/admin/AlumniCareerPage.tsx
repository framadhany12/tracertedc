import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { IconButton, RowActions } from '../../components/IconButton';
import { WhatsappAction } from '../../components/WhatsappAction';
import { CountStat } from '../../components/stats/StatParts';
import { TracerBadge } from '../../components/status';
import { Badge, Button, ButtonLink, cx, EmptyState, ErrorState, Input, Loading, Notice, PageHeader, SearchInput, Select, TableWrap } from '../../components/ui';
import { download, get, openSigned } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { activityLabel } from '../../lib/labels';
import type { TracerStatus } from '@tracer/shared';

type Activity = 'bekerja' | 'wiraswasta' | 'studi_lanjut' | 'mencari_kerja' | 'belum_diketahui';
const ACTIVITIES: Activity[] = ['bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja', 'belum_diketahui'];
const activityTone: Record<Activity, 'success' | 'info' | 'warn' | 'neutral'> = {
  bekerja: 'success',
  wiraswasta: 'success',
  studi_lanjut: 'info',
  mencari_kerja: 'warn',
  belum_diketahui: 'neutral',
};

interface Row {
  id: string;
  nim: string;
  name: string;
  email: string | null;
  phone: string | null;
  graduationYear: number;
  studyProgram: { name: string; level: string; department: { name: string } | null };
  activity: Activity;
  activityLabel: string;
  currentJob: string | null;
  waitingMonths: number | null;
  tracerStatus: TracerStatus | null;
  hasCv: boolean;
  counts: { sertifikasi: number; pelatihan: number; seminar: number; organisasi: number };
}
interface ListResponse {
  total: number;
  page: number;
  pageSize: number;
  summary: Partial<Record<Activity, number>>;
  items: Row[];
}
interface Program {
  id: string;
  name: string;
  level: string;
  department: { name: string } | null;
}

const PDF_LIMIT = 200;

function queryString(f: { q: string; studyProgramId: string; graduationYear: string; activity: string; page?: number }, extra: Record<string, string> = {}) {
  const sp = new URLSearchParams();
  if (f.q.trim()) sp.set('q', f.q.trim());
  if (f.studyProgramId) sp.set('studyProgramId', f.studyProgramId);
  if (f.graduationYear) sp.set('graduationYear', f.graduationYear);
  if (f.activity) sp.set('activity', f.activity);
  if (f.page && f.page > 1) sp.set('page', String(f.page));
  Object.entries(extra).forEach(([k, v]) => sp.set(k, v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * Data karier alumni dalam cakupan admin (jurusan/prodi; universitas = semua):
 * status kegiatan sesuai isian alumni, pekerjaan saat ini, kelengkapan profil, dan ekspor PDF.
 */
export function AlumniCareerPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ q: '', studyProgramId: '', graduationYear: '', activity: '', page: 1 });
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === search ? f : { ...f, q: search, page: 1 })), 350);
    return () => clearTimeout(t);
  }, [search]);

  const programs = useQuery({ queryKey: ['career-programs'], queryFn: () => get<Program[]>('/admin/career/programs') });
  const list = useQuery({
    queryKey: ['career-alumni', filters],
    queryFn: () => get<ListResponse>(`/admin/career/alumni${queryString(filters)}`),
    placeholderData: keepPreviousData,
  });
  const exportPdf = useMutation({
    mutationFn: (mode: 'selected' | 'all') =>
      download(
        `/admin/career/alumni/export.pdf${queryString({ ...filters, page: undefined }, mode === 'selected' ? { ids: [...selected].join(',') } : {})}`,
        mode === 'selected' && selected.size === 1 ? 'profil-alumni.pdf' : 'rekap-alumni.pdf',
      ),
  });
  const onePdf = useMutation({ mutationFn: (r: Row) => download(`/admin/career/alumni/${r.id}/pdf`, `profil-${r.nim}.pdf`) });
  const cv = useMutation({ mutationFn: (r: Row) => openSigned(`/admin/career/alumni/${r.id}/cv-url`) });

  const set = (patch: Partial<typeof filters>) => {
    setSelected(new Set());
    setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  };
  const d = list.data;
  const totalAll = d ? Object.values(d.summary).reduce((t, n) => t + (n ?? 0), 0) : 0;
  const pageIds = d?.items.map((r) => r.id) ?? [];
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const error = (exportPdf.error ?? onePdf.error ?? cv.error) as Error | null;
  const scopeText = user?.adminScope === 'universitas' ? 'Semua program studi.' : 'Hanya program studi dalam cakupan Anda.';

  return (
    <>
      <PageHeader
        eyebrow="Alumni"
        title="Karier alumni"
        actions={
          <div className="flex flex-wrap gap-2">
            {selected.size > 0 && (
              <Button variant="secondary" busy={exportPdf.isPending && exportPdf.variables === 'selected'} onClick={() => exportPdf.mutate('selected')}>
                Ekspor PDF terpilih ({selected.size})
              </Button>
            )}
            <Button busy={exportPdf.isPending && exportPdf.variables === 'all'} disabled={!d?.total} onClick={() => exportPdf.mutate('all')}>
              Ekspor PDF {d && d.total > PDF_LIMIT ? `(${PDF_LIMIT} pertama)` : 'semua hasil'}
            </Button>
          </div>
        }
      >
        Status kegiatan dan pekerjaan sesuai isian alumni, beserta sertifikasi, pelatihan, seminar, dan organisasi. {scopeText} PDF memuat data diri, riwayat karier, tautan CV, dan tautan bukti setiap sertifikat.
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <button type="button" onClick={() => set({ activity: '' })} className={cx('rounded-xl text-left', !filters.activity && 'ring-2 ring-brand-strong')} aria-pressed={!filters.activity}>
          <CountStat variant="tile" value={totalAll} label="Semua alumni" tone="brand" />
        </button>
        {ACTIVITIES.map((a) => (
          <button key={a} type="button" onClick={() => set({ activity: filters.activity === a ? '' : a })} className={cx('rounded-xl text-left', filters.activity === a && 'ring-2 ring-brand-strong')} aria-pressed={filters.activity === a}>
            <CountStat variant="tile" value={d?.summary[a] ?? 0} label={activityLabel[a]} />
          </button>
        ))}
      </div>

      <div className="mb-3 mt-6 grid gap-3 rounded-xl border border-hairline bg-panel p-3 md:grid-cols-[minmax(0,1fr)_220px_140px_180px]">
        <div>
          <label htmlFor="cari-karier" className="sr-only">Cari nama atau NIM</label>
          <SearchInput id="cari-karier" placeholder="Cari nama atau NIM" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div>
          <label htmlFor="prodi-karier" className="sr-only">Program studi</label>
          <Select id="prodi-karier" value={filters.studyProgramId} onChange={(e) => set({ studyProgramId: e.target.value })}>
            <option value="">Semua prodi</option>
            {programs.data?.map((p) => <option key={p.id} value={p.id}>{p.level} {p.name}</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor="tahun-karier" className="sr-only">Tahun lulus</label>
          <Input id="tahun-karier" inputMode="numeric" maxLength={4} placeholder="Tahun lulus" value={filters.graduationYear} onChange={(e) => set({ graduationYear: e.target.value.replace(/\D/g, '') })} />
        </div>
        <div>
          <label htmlFor="status-karier" className="sr-only">Status kegiatan</label>
          <Select id="status-karier" value={filters.activity} onChange={(e) => set({ activity: e.target.value })}>
            <option value="">Semua status</option>
            {ACTIVITIES.map((a) => <option key={a} value={a}>{activityLabel[a]}</option>)}
          </Select>
        </div>
      </div>

      {error && <div className="mb-3"><Notice tone="error">{error.message}</Notice></div>}

      {list.isPending ? (
        <Loading what="data alumni" />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : !d?.items.length ? (
        <EmptyState title="Tidak ada alumni yang cocok">Ubah kata kunci atau filter.</EmptyState>
      ) : (
        <div className={list.isFetching ? 'opacity-70 transition-opacity' : undefined}>
          <TableWrap>
            <table className="data-table min-w-[1180px]">
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua di halaman ini"
                      className="h-4 w-4 accent-[rgb(var(--brand-strong))]"
                      checked={allOnPage}
                      onChange={() => setSelected((s) => {
                        const n = new Set(s);
                        pageIds.forEach((id) => (allOnPage ? n.delete(id) : n.add(id)));
                        return n;
                      })}
                    />
                  </th>
                  <th>Alumni</th>
                  <th>Program studi</th>
                  <th className="text-right">Lulus</th>
                  <th>Status kegiatan</th>
                  <th>Pekerjaan / usaha saat ini</th>
                  <th>Tracer</th>
                  <th className="text-right" title="Sertifikasi · Pelatihan · Seminar · Organisasi">Sert/Pel/Sem/Org</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input type="checkbox" aria-label={`Pilih ${r.name}`} className="h-4 w-4 accent-[rgb(var(--brand-strong))]" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                    </td>
                    <th scope="row" className="font-normal">
                      <span className="block font-medium text-ink">{r.name}</span>
                      <span className="block text-caption text-steel">{r.nim}{r.email ? ` · ${r.email}` : ''}</span>
                      {r.phone && <span className="block text-caption text-steel">{r.phone}</span>}
                    </th>
                    <td>
                      <span className="block text-ink">{r.studyProgram.level} {r.studyProgram.name}</span>
                      {r.studyProgram.department && <span className="block text-caption text-steel">Jurusan {r.studyProgram.department.name}</span>}
                    </td>
                    <td className="text-right tabular-nums">{r.graduationYear}</td>
                    <td>
                      <Badge tone={activityTone[r.activity]}>{r.activityLabel}</Badge>
                      {r.waitingMonths !== null && <span className="mt-1 block text-caption text-steel">Masa tunggu {r.waitingMonths} bln</span>}
                    </td>
                    <td className="max-w-[240px] text-charcoal">{r.currentJob ?? <span className="text-steel">—</span>}</td>
                    <td>{r.tracerStatus ? <TracerBadge status={r.tracerStatus} /> : <span className="text-steel">—</span>}</td>
                    <td className="whitespace-nowrap text-right tabular-nums text-charcoal">
                      {r.counts.sertifikasi} · {r.counts.pelatihan} · {r.counts.seminar} · {r.counts.organisasi}
                    </td>
                    <td className="text-right">
                      <RowActions>
                        <WhatsappAction
                          name={r.name}
                          phone={r.phone}
                          message={`Halo ${r.name}, kami dari admin Tracer Study Politeknik TEDC (${r.studyProgram.level} ${r.studyProgram.name}, lulusan ${r.graduationYear}).`}
                        />
                        <IconButton icon="file" label={r.hasCv ? 'Unduh CV' : 'Alumni belum mengunggah CV'} disabled={!r.hasCv} busy={cv.isPending && cv.variables?.id === r.id} onClick={() => cv.mutate(r)} />
                        <IconButton icon="download" label="Ekspor profil ke PDF" tone="primary" busy={onePdf.isPending && onePdf.variables?.id === r.id} onClick={() => onePdf.mutate(r)} />
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-body-sm text-steel">
            <span>
              {d.total} alumni · halaman {d.page} dari {Math.max(1, Math.ceil(d.total / d.pageSize))}
              {selected.size > 0 && ` · ${selected.size} dipilih`}
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={d.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Sebelumnya</Button>
              <Button variant="ghost" disabled={d.page * d.pageSize >= d.total} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Berikutnya</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Tujuan tautan "CV" di PDF: tautan permanen ke aplikasi (perlu login admin), lalu diteruskan
 * ke URL unduhan bertanda tangan yang berumur pendek.
 */
export function AlumniCvRedirectPage() {
  const { id } = useParams();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    openSigned(`/admin/career/alumni/${id}/cv-url`).catch((e: Error) => setError(e.message));
  }, [id]);
  return (
    <div className="max-w-prose">
      <PageHeader eyebrow="Alumni" title="CV alumni">
        {error ? undefined : 'CV sedang diunduh. Bila unduhan tidak mulai, muat ulang halaman ini.'}
      </PageHeader>
      {error && <Notice tone="error">{error}</Notice>}
      <ButtonLink to="/admin/karier-alumni" variant="secondary">Ke Karier alumni</ButtonLink>
    </div>
  );
}
