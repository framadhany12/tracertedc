import { useMemo, useState } from 'react';
import { EmptyState, SearchInput, Select } from '../ui';
import type { StatsProgress } from '../../lib/types';
import { Legend, percentText, ProgressBar } from './StatParts';

export const yearText = (year: number | null) => (year === null ? 'semua angkatan' : `lulusan ${year}`);

/** Pilihan tahun lulus; nilai "semua" = seluruh angkatan. */
export function YearSelect({ years, value, onChange, id = 'tahun' }: { years: number[]; value: number | null; onChange: (v: string) => void; id?: string }) {
  return (
    <div className="w-full sm:w-48">
      <label htmlFor={id} className="mb-1.5 block text-body-sm font-medium text-ink">Tahun lulus</label>
      <Select id={id} value={value === null ? 'semua' : String(value)} onChange={(e) => onChange(e.target.value)}>
        <option value="semua">Semua tahun</option>
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </Select>
    </div>
  );
}

type Sort = 'nama' | 'tertinggi' | 'terendah' | 'terbanyak';
const SORT_LABEL: Record<Sort, string> = { nama: 'Nama prodi', tertinggi: 'Persentase tertinggi', terendah: 'Persentase terendah', terbanyak: 'Alumni terbanyak' };

/** Progres pengisian per prodi: cari & urutkan di sisi klien, batang bertumpuk, dan tabel rincian dengan baris total. */
export function ProgressSection({ progress: p }: { progress: StatsProgress }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('nama');
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const ratio = (x: StatsProgress['programs'][number]) => (x.total ? x.selesai / x.total : 0);
    const list = p.programs.filter((x) => !needle || `${x.level} ${x.name}`.toLowerCase().includes(needle));
    if (sort === 'tertinggi') return [...list].sort((a, b) => ratio(b) - ratio(a));
    if (sort === 'terendah') return [...list].sort((a, b) => ratio(a) - ratio(b));
    if (sort === 'terbanyak') return [...list].sort((a, b) => b.total - a.total);
    return list;
  }, [p.programs, q, sort]);

  if (!p.total) {
    return (
      <div className="mt-6">
        <EmptyState title="Belum ada data alumni">Progres muncul setelah data lulusan diimpor.</EmptyState>
      </div>
    );
  }
  return (
    <>
      <div className="mt-6 rounded-xl border border-hairline bg-panel p-5 sm:p-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <Legend />
          {p.programs.length > 1 && (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,240px)_200px]">
              <div>
                <label htmlFor="cari-prodi" className="sr-only">Cari program studi</label>
                <SearchInput id="cari-prodi" placeholder="Cari program studi" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div>
                <label htmlFor="urut-prodi" className="sr-only">Urutkan</label>
                <Select id="urut-prodi" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  {(Object.keys(SORT_LABEL) as Sort[]).map((s) => <option key={s} value={s}>{SORT_LABEL[s]}</option>)}
                </Select>
              </div>
            </div>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="mt-6 text-body-sm text-steel">Tidak ada program studi yang cocok dengan “{q}”.</p>
        ) : (
          <ul className="mt-5 flex flex-col gap-3" aria-live="polite">
            {rows.map((prog) => (
              <li key={prog.level + prog.name} className="grid gap-1 sm:grid-cols-[260px_minmax(0,1fr)_72px] sm:items-center sm:gap-4">
                <span className="text-body-sm text-ink">
                  {prog.level} {prog.name} <span className="text-caption text-steel">· {prog.total} alumni</span>
                </span>
                <ProgressBar selesai={prog.selesai} sedang={prog.sedang} belum={prog.belum} label={`${prog.level} ${prog.name}`} />
                <span className="text-body-sm font-medium tabular-nums text-ink sm:text-right">{percentText(prog.selesai, prog.total)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative mt-6 overflow-x-auto rounded-xl border border-hairline bg-panel">
        <table className="data-table min-w-[640px]">
          <caption className="sr-only">Rincian pengisian per program studi, {yearText(p.year)}</caption>
          <thead>
            <tr>
              <th scope="col" className="font-medium">Program studi</th>
              <th scope="col" className="text-right font-medium">Selesai</th>
              <th scope="col" className="text-right font-medium">Sedang</th>
              <th scope="col" className="text-right font-medium">Belum</th>
              <th scope="col" className="text-right font-medium">Jumlah</th>
              <th scope="col" className="text-right font-medium">Persentase</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((prog) => (
              <tr key={prog.level + prog.name} className="transition-colors hover:bg-surface-soft">
                <th scope="row" className="font-normal text-ink">{prog.level} {prog.name}</th>
                <td className="text-right tabular-nums">{prog.selesai}</td>
                <td className="text-right tabular-nums">{prog.sedang}</td>
                <td className="text-right tabular-nums">{prog.belum}</td>
                <td className="text-right tabular-nums">{prog.total}</td>
                <td className="text-right tabular-nums">{percentText(prog.selesai, prog.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="text-ink">Total semua prodi</th>
              <td className="text-right tabular-nums">{p.selesai}</td>
              <td className="text-right tabular-nums">{p.sedang}</td>
              <td className="text-right tabular-nums">{p.belum}</td>
              <td className="text-right tabular-nums">{p.total}</td>
              <td className="text-right tabular-nums">{percentText(p.selesai, p.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
