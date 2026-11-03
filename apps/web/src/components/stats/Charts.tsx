import { ReactNode, useMemo, useState } from 'react';
import { cx } from '../ui';
import { useReveal } from '../../lib/motion';

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const pct = (part: number, total: number) => (total ? `${fmt.format(Math.round((part / total) * 1000) / 10)}%` : '—');

/** Warna seri berurutan. Teks angka selalu ikut, jadi warna bukan satu-satunya pembawa arti. */
export const SERIES = ['text-chart-1', 'text-chart-2', 'text-chart-3', 'text-chart-4', 'text-chart-5'] as const;

export type Slice = { key: string; label: string; value: number };

/** Tabel data di balik grafik: dibuka saat dibutuhkan, selalu ada untuk keyboard & pembaca layar. */
export function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="group mt-4">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-body-sm font-medium text-brand-strong lg:min-h-8">
        <span aria-hidden className="transition-transform group-open:rotate-90">›</span>
        Lihat data tabel
      </summary>
      <div className="relative mt-2 overflow-x-auto rounded-lg border border-hairline-soft">
        <table className="data-table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={cx('font-medium', i > 0 && 'text-right')}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r[0])}>
                {r.map((c, i) => (i === 0 ? <th key={i} scope="row" className="font-normal text-ink">{c}</th> : <td key={i} className="text-right tabular-nums">{c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * Donat: arahkan kursor atau fokus ke legenda untuk menyorot satu kategori (angka tengah ikut berubah);
 * klik legenda untuk menyembunyikan kategori dari perhitungan.
 */
export function DonutChart({ title, items, centerLabel }: { title: string; items: Slice[]; centerLabel: string }) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<string | null>(null);
  const shown = items.filter((i) => !hidden.has(i.key));
  const total = shown.reduce((t, i) => t + i.value, 0);
  const focus = active ? shown.find((i) => i.key === active) : null;
  const r = 15.915; // keliling = 100, jadi dasharray langsung dalam persen
  let offset = 25; // mulai dari jam 12

  const toggle = (key: string) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(key)) next.delete(key);
      else if (items.length - next.size > 1) next.add(key);
      return next;
    });

  return (
    <div ref={ref}>
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <svg viewBox="0 0 42 42" className="h-44 w-44 shrink-0" role="img" aria-label={`${title}: ${shown.map((i) => `${i.label} ${i.value}`).join(', ')}`}>
          <circle cx="21" cy="21" r={r} fill="none" strokeWidth="6" className="stroke-current text-surface" />
          {total > 0 &&
            items.map((it, idx) => {
              if (hidden.has(it.key)) return null;
              const len = (it.value / total) * 100;
              const dim = active && active !== it.key;
              const el = (
                <circle
                  key={it.key}
                  cx="21"
                  cy="21"
                  r={r}
                  fill="none"
                  strokeWidth={active === it.key ? 7.5 : 6}
                  className={cx(
                    'cursor-pointer stroke-current transition-[stroke-dasharray,stroke-width,opacity] duration-500 ease-out motion-reduce:transition-none',
                    SERIES[idx % SERIES.length],
                    dim && 'opacity-30',
                  )}
                  strokeDasharray={visible ? `${len} ${100 - len}` : '0 100'}
                  strokeDashoffset={offset}
                  onPointerEnter={() => setActive(it.key)}
                  onPointerLeave={() => setActive(null)}
                />
              );
              offset -= len;
              return el;
            })}
          <text x="21" y="20.5" textAnchor="middle" className="pointer-events-none fill-current text-ink" style={{ fontSize: 7, fontWeight: 600 }}>
            {focus ? pct(focus.value, total) : fmt.format(total)}
          </text>
          <text x="21" y="26.5" textAnchor="middle" className="pointer-events-none fill-current text-steel" style={{ fontSize: 3.2 }}>
            {focus ? focus.label.toLowerCase() : centerLabel}
          </text>
        </svg>
        <ul className="flex w-full flex-col gap-1 text-body-sm" aria-label={`Legenda ${title}`}>
          {items.map((it, idx) => {
            const off = hidden.has(it.key);
            return (
              <li key={it.key}>
                <button
                  type="button"
                  aria-pressed={!off}
                  onClick={() => toggle(it.key)}
                  onPointerEnter={() => !off && setActive(it.key)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => !off && setActive(it.key)}
                  onBlur={() => setActive(null)}
                  className={cx(
                    'grid min-h-11 w-full grid-cols-[12px_minmax(0,1fr)_auto_64px] items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-surface lg:min-h-9',
                    active === it.key && 'bg-surface',
                    off && 'opacity-50',
                  )}
                >
                  <span aria-hidden className={cx('h-3 w-3 rounded-full', off ? 'border border-current bg-transparent' : 'bg-current', SERIES[idx % SERIES.length])} />
                  <span className={cx('truncate text-charcoal', off && 'line-through')}>{it.label}</span>
                  <span className="tabular-nums text-ink">{fmt.format(it.value)}</span>
                  <span className="text-right tabular-nums text-steel">{off ? 'tersembunyi' : pct(it.value, total)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 text-caption text-steel">Klik legenda untuk menyembunyikan atau menampilkan kategori.</p>
      <DataTable caption={title} head={['Kategori', 'Jumlah', 'Persentase']} rows={items.map((i) => [i.label, i.value, pct(i.value, items.reduce((t, x) => t + x.value, 0))])} />
    </div>
  );
}

/** Batang horizontal berlabel; baris yang disorot (kursor/fokus) tetap terang, sisanya meredup. */
export function BarList({ items, total, tone = 'text-brand', emptyText = 'Belum ada data.' }: { items: Slice[]; total?: number; tone?: string; emptyText?: string }) {
  const { ref, visible } = useReveal<HTMLUListElement>();
  const [active, setActive] = useState<string | null>(null);
  const sum = total ?? items.reduce((t, i) => t + i.value, 0);
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!sum) return <p className="text-body-sm text-steel">{emptyText}</p>;
  return (
    <ul ref={ref} className="flex flex-col gap-1" onPointerLeave={() => setActive(null)}>
      {items.map((it, i) => (
        <li
          key={it.key}
          tabIndex={0}
          aria-label={`${it.label}: ${fmt.format(it.value)}, ${pct(it.value, sum)}`}
          onPointerEnter={() => setActive(it.key)}
          onFocus={() => setActive(it.key)}
          onBlur={() => setActive(null)}
          className={cx(
            'grid min-h-10 grid-cols-[minmax(96px,140px)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 text-body-sm transition-[background-color,opacity] duration-200',
            active === it.key && 'bg-surface',
            active && active !== it.key && 'opacity-50',
          )}
        >
          <span aria-hidden className="text-charcoal">{it.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface" aria-hidden>
            <span
              className={cx('block h-full rounded-full bg-current transition-[width] duration-700 ease-out motion-reduce:transition-none', tone)}
              style={{ width: visible ? `${(it.value / max) * 100}%` : '0%', transitionDelay: `${i * 80}ms` }}
            />
          </span>
          <span aria-hidden className="min-w-[88px] text-right tabular-nums text-ink">
            {fmt.format(it.value)} <span className="text-steel">· {pct(it.value, sum)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

type TrendPoint = { year: number; alumni: number; respondents: number };
const TREND_SERIES = [
  { key: 'alumni' as const, label: 'Alumni terdata', swatch: 'border-t-2 border-dashed border-chart-5' },
  { key: 'respondents' as const, label: 'Sudah mengisi', swatch: 'border-t-[3px] border-brand' },
];

/**
 * Tren per tahun lulus: area untuk "sudah mengisi", garis putus untuk "alumni terdata".
 * Kursor atau tombol panah (setelah grafik difokus) memilih tahun; tooltip menampilkan angka dan tingkat respons.
 */
export function TrendChart({ data }: { data: TrendPoint[] }) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const [off, setOff] = useState<Set<string>>(new Set());
  const [idx, setIdx] = useState<number | null>(null);
  const W = 600;
  const H = 220;
  const pad = { l: 40, r: 16, t: 16, b: 28 };

  const geo = useMemo(() => {
    const max = Math.max(1, ...data.map((d) => d.alumni));
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    const top = Math.ceil(max / step) * step;
    const x = (i: number) => (data.length === 1 ? (pad.l + W - pad.r) / 2 : pad.l + (i * (W - pad.l - pad.r)) / (data.length - 1));
    const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
    return { top, x, y };
  }, [data]);

  if (!data.length) return <p className="text-body-sm text-steel">Belum ada data alumni.</p>;
  const { top, x, y } = geo;
  const line = (k: 'alumni' | 'respondents') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d[k])}`).join(' ');
  const area = `${line('respondents')} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = [0, top / 2, top];
  const pick = (clientX: number, rect: DOMRect) => {
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    data.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setIdx(best);
  };
  const cur = idx !== null ? data[idx] : null;

  return (
    <div ref={ref}>
      <ul className="flex flex-wrap gap-2" aria-label="Seri grafik">
        {TREND_SERIES.map((s) => {
          const hidden = off.has(s.key);
          return (
            <li key={s.key}>
              <button
                type="button"
                aria-pressed={!hidden}
                onClick={() =>
                  setOff((o) => {
                    const n = new Set(o);
                    if (n.has(s.key)) n.delete(s.key);
                    else n.add(s.key);
                    return n;
                  })
                }
                className={cx('inline-flex min-h-11 items-center gap-2 rounded-full border border-hairline px-3 text-caption text-charcoal hover:bg-surface lg:min-h-8', hidden && 'opacity-50')}
              >
                <span aria-hidden className={cx('w-4', s.swatch)} />
                <span className={hidden ? 'line-through' : undefined}>{s.label}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`Alumni dan responden per tahun lulus: ${data.map((d) => `${d.year} ${d.respondents} dari ${d.alumni}`).join('; ')}`}
          tabIndex={0}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={() => setIdx(null)}
          onFocus={() => setIdx((i) => i ?? data.length - 1)}
          onBlur={() => setIdx(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') setIdx((i) => Math.min(data.length - 1, (i ?? -1) + 1));
            if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, (i ?? data.length) - 1));
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-current text-hairline-soft" strokeWidth="1" />
              <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="fill-current text-steel" style={{ fontSize: 11 }}>{fmt.format(t)}</text>
            </g>
          ))}
          {data.map((d, i) => (
            <text key={d.year} x={x(i)} y={H - 8} textAnchor="middle" className={cx('fill-current', idx === i ? 'text-ink' : 'text-steel')} style={{ fontSize: 11, fontWeight: idx === i ? 600 : 400 }}>
              {d.year}
            </text>
          ))}
          <g className={cx('transition-opacity duration-700 motion-reduce:transition-none', visible ? 'opacity-100' : 'opacity-0')}>
            {!off.has('respondents') && (
              <>
                <path d={area} className="fill-current text-brand" opacity={0.15} />
                <path d={line('respondents')} fill="none" strokeWidth="2.5" strokeLinejoin="round" className="stroke-current text-brand" />
              </>
            )}
            {!off.has('alumni') && <path d={line('alumni')} fill="none" strokeWidth="2" strokeDasharray="6 5" className="stroke-current text-chart-5" />}
            {data.map((d, i) => (
              <g key={d.year}>
                {!off.has('alumni') && <circle cx={x(i)} cy={y(d.alumni)} r={idx === i ? 5 : 3} className="fill-current text-chart-5" />}
                {!off.has('respondents') && <circle cx={x(i)} cy={y(d.respondents)} r={idx === i ? 6 : 3.5} className="fill-current text-brand" />}
              </g>
            ))}
          </g>
          {idx !== null && <line x1={x(idx)} x2={x(idx)} y1={pad.t} y2={H - pad.b} className="stroke-current text-control" strokeWidth="1" strokeDasharray="3 3" />}
        </svg>
        {cur && idx !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 min-w-[176px] -translate-x-1/2 rounded-lg border border-hairline bg-panel-raised px-3 py-2 text-caption shadow-card"
            style={{ left: `clamp(88px, ${(x(idx) / W) * 100}%, calc(100% - 88px))` }}
          >
            <p className="font-semibold text-ink">Lulusan {cur.year}</p>
            <p className="mt-1 flex justify-between gap-4 text-charcoal"><span>Alumni terdata</span><span className="tabular-nums">{fmt.format(cur.alumni)}</span></p>
            <p className="flex justify-between gap-4 text-charcoal"><span>Sudah mengisi</span><span className="tabular-nums">{fmt.format(cur.respondents)}</span></p>
            <p className="mt-1 flex justify-between gap-4 font-medium text-brand-strong"><span>Tingkat respons</span><span className="tabular-nums">{pct(cur.respondents, cur.alumni)}</span></p>
          </div>
        )}
      </div>
      <DataTable
        caption="Alumni dan responden per tahun lulus"
        head={['Tahun lulus', 'Alumni terdata', 'Sudah mengisi', 'Tingkat respons']}
        rows={data.map((d) => [d.year, d.alumni, d.respondents, pct(d.respondents, d.alumni)])}
      />
    </div>
  );
}

/** Kartu pembungkus grafik. `action` untuk kontrol kecil di kanan judul. */
export function ChartCard({ title, hint, children, className, action }: { title: string; hint?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cx('rounded-xl border border-hairline bg-panel p-5 sm:p-6', className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-body-md font-semibold text-ink">{title}</h3>
          {hint && <p className="mt-1 text-caption text-steel">{hint}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
