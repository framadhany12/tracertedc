import { useState } from 'react';
import { cx } from '../ui';
import { useReveal } from '../../lib/motion';
import type { StatsQuestionnaire } from '../../lib/types';
import { DataTable } from './Charts';

const fmt = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtRate = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt.format(Math.abs(v))}`;
/** Skor 0–5 → lebar/posisi persen di lintasan (batang berpangkal di 0). */
const at = (v: number) => `${(v / 5) * 100}%`;

type Competency = StatsQuestionnaire['competencies'][number];

const SERIES = [
  { key: 'atGraduation' as const, label: 'Dikuasai saat lulus', dot: 'bg-chart-2' },
  { key: 'required' as const, label: 'Diperlukan dalam pekerjaan', dot: 'bg-chart-1' },
];

/**
 * F17: perbandingan kompetensi saat lulus (chart-2) vs yang diperlukan pekerjaan (chart-1), rata-rata skala 1–5,
 * sebagai diagram batang berpasangan. Diurutkan dari kesenjangan terbesar; angka selisih selalu tertulis.
 */
export function CompetencyGapChart({ items }: { items: Competency[] }) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const [active, setActive] = useState<string | null>(null);
  const rows = items
    .filter((c) => c.atGraduation !== null && c.required !== null)
    .map((c) => ({ ...c, gap: Math.round((c.atGraduation! - c.required!) * 10) / 10 }))
    .sort((x, y) => x.gap - y.gap);
  if (!rows.length) return <p className="text-body-sm text-steel">Belum ada responden yang mengisi bagian kompetensi.</p>;
  const cur = rows.find((r) => r.key === active) ?? null;
  const short = rows.filter((r) => r.gap < 0).slice(0, 3);

  return (
    <div ref={ref}>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-caption text-charcoal" aria-label="Legenda">
        {SERIES.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-2">
            <span aria-hidden className={cx('h-2.5 w-4 rounded-sm', s.dot)} />
            {s.label}
          </li>
        ))}
        <li className="inline-flex items-center gap-2 text-steel">Selisih = saat lulus − diperlukan</li>
      </ul>

      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[520px]">
          <div aria-hidden className="grid grid-cols-[150px_minmax(0,1fr)_64px] gap-3 px-2 text-caption text-steel">
            <span />
            <span className="relative h-4">
              {[0, 1, 2, 3, 4, 5].map((t) => (
                <span key={t} className={cx('absolute tabular-nums', t === 0 ? '' : t === 5 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: at(t) }}>{t}</span>
              ))}
            </span>
            <span className="text-right">Selisih</span>
          </div>
          <ul className="mt-1 flex flex-col" onPointerLeave={() => setActive(null)}>
            {rows.map((r, i) => {
              return (
                <li
                  key={r.key}
                  tabIndex={0}
                  aria-label={`${r.name}: saat lulus ${fmt.format(r.atGraduation!)}, diperlukan ${fmt.format(r.required!)}, selisih ${signed(r.gap)}`}
                  onPointerEnter={() => setActive(r.key)}
                  onFocus={() => setActive(r.key)}
                  onBlur={() => setActive(null)}
                  className={cx(
                    'grid min-h-12 grid-cols-[150px_minmax(0,1fr)_64px] items-center gap-3 rounded-md px-2 py-1.5 text-body-sm transition-[background-color,opacity] duration-200',
                    active === r.key && 'bg-surface',
                    active && active !== r.key && 'opacity-50',
                  )}
                >
                  <span aria-hidden className="truncate text-charcoal">{r.name}</span>
                  <span aria-hidden className="relative flex flex-col gap-0.5">
                    {[0, 1, 2, 3, 4, 5].map((t) => (
                      <span key={t} className="absolute -inset-y-1 w-px bg-hairline-soft" style={{ left: at(t) }} />
                    ))}
                    {SERIES.map((s) => (
                      <span key={s.key} className="relative flex h-3 items-center gap-1.5">
                        <span
                          className={cx('h-full rounded-r-[4px] transition-[width] duration-700 ease-out motion-reduce:transition-none', s.dot)}
                          style={{ width: visible ? at(r[s.key]!) : '0%', transitionDelay: `${i * 50}ms` }}
                        />
                        {active === r.key && <span className="text-caption tabular-nums text-ink">{fmt.format(r[s.key]!)}</span>}
                      </span>
                    ))}
                  </span>
                  <span aria-hidden className={cx('text-right tabular-nums', r.gap < 0 ? 'font-semibold text-ink' : 'text-steel')}>{signed(r.gap)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p role="status" className="mt-3 min-h-10 rounded-md bg-surface px-3 py-2 text-caption text-charcoal">
        {cur ? (
          <>
            <span className="font-semibold text-ink">{cur.name}</span>: saat lulus {fmt.format(cur.atGraduation!)}, diperlukan {fmt.format(cur.required!)} (selisih {signed(cur.gap)}).{' '}
            {cur.belowRequiredRate !== null && `${fmtRate.format(cur.belowRequiredRate)}% dari ${cur.respondents} responden menilai kemampuannya saat lulus di bawah kebutuhan pekerjaan.`}
          </>
        ) : short.length ? (
          <>Kesenjangan terbesar: {short.map((r) => `${r.name} (${signed(r.gap)})`).join(', ')}. Arahkan kursor ke baris untuk rinciannya.</>
        ) : (
          <>Rata-rata kompetensi saat lulus sudah setara atau di atas kebutuhan pekerjaan untuk semua aspek.</>
        )}
      </p>

      <DataTable
        caption="Kompetensi saat lulus dibanding yang diperlukan dalam pekerjaan"
        head={['Kompetensi', 'Saat lulus', 'Diperlukan', 'Selisih', 'Di bawah kebutuhan', 'Responden']}
        rows={rows.map((r) => [
          r.name,
          fmt.format(r.atGraduation!),
          fmt.format(r.required!),
          signed(r.gap),
          r.belowRequiredRate === null ? '—' : `${fmtRate.format(r.belowRequiredRate)}%`,
          r.respondents,
        ])}
      />
    </div>
  );
}

/** Batang skor rata-rata pada skala 1–5 (mis. penekanan metode pembelajaran). */
export function ScoreList({ items, max = 5, emptyText }: { items: { key: string; label: string; score: number | null; respondents: number }[]; max?: number; emptyText: string }) {
  const { ref, visible } = useReveal<HTMLUListElement>();
  const [active, setActive] = useState<string | null>(null);
  const rows = items.filter((i) => i.score !== null);
  if (!rows.length) return <p className="text-body-sm text-steel">{emptyText}</p>;
  return (
    <ul ref={ref} className="flex flex-col gap-1" onPointerLeave={() => setActive(null)}>
      {rows.map((it, i) => (
        <li
          key={it.key}
          tabIndex={0}
          aria-label={`${it.label}: ${fmt.format(it.score!)} dari ${max}, ${it.respondents} responden`}
          onPointerEnter={() => setActive(it.key)}
          onFocus={() => setActive(it.key)}
          onBlur={() => setActive(null)}
          className={cx(
            'grid min-h-10 grid-cols-[minmax(110px,170px)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 text-body-sm transition-[background-color,opacity] duration-200',
            active === it.key && 'bg-surface',
            active && active !== it.key && 'opacity-50',
          )}
        >
          <span aria-hidden className="truncate text-charcoal">{it.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden>
            <span
              className="block h-full rounded-full bg-current text-brand transition-[width] duration-700 ease-out motion-reduce:transition-none"
              style={{ width: visible ? `${(it.score! / max) * 100}%` : '0%', transitionDelay: `${i * 50}ms` }}
            />
          </span>
          <span aria-hidden className="min-w-[88px] text-right tabular-nums text-ink">
            {fmt.format(it.score!)} <span className="text-steel">/ {max}{active === it.key ? ` · ${it.respondents} resp.` : ''}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
