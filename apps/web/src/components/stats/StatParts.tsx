import { useState } from 'react';
import { cx } from '../ui';
import { useCountUp, useReveal } from '../../lib/motion';

const id = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/**
 * Angka besar yang menghitung naik saat terlihat. `null` = belum ada data, ditulis jujur.
 * `tile` = kartu sendiri (dasbor); bawaan = sel di dalam kartu bersama.
 */
export function CountStat({
  value,
  suffix = '',
  label,
  hint,
  tone = 'ink',
  variant = 'plain',
}: {
  value: number | null;
  suffix?: string;
  label: string;
  hint?: string;
  tone?: 'ink' | 'brand';
  variant?: 'plain' | 'tile' | 'focus';
}) {
  const { ref, value: shown } = useCountUp(value);
  const decimals = value !== null && !Number.isInteger(value);
  const number = (
    <p
      className={cx(
        'font-semibold leading-none tracking-[-0.5px] tabular-nums',
        variant === 'plain' ? 'text-[32px] sm:text-[40px]' : 'text-[30px] sm:text-[32px]',
        variant === 'focus' ? 'text-on-brand' : tone === 'brand' ? 'text-brand-strong' : 'text-ink',
      )}
    >
      <span ref={ref as React.RefObject<HTMLSpanElement>} aria-hidden>
        {value === null ? '—' : `${decimals ? id.format(Math.round(shown * 10) / 10) : id.format(Math.round(shown))}${suffix}`}
      </span>
      <span className="sr-only">{value === null ? 'Belum ada data' : `${id.format(value)}${suffix}`}</span>
    </p>
  );
  if (variant === 'focus') {
    // Satu per halaman: titik fokus layar. Teks memakai on-brand supaya kontras 4.5:1 di kedua tema.
    return (
      <div className="rounded-xl border border-brand-strong bg-brand-strong p-4 text-on-brand sm:p-5">
        <p className="text-body-sm">{label}</p>
        <div className="mt-3">{number}</div>
        {hint && <p className="mt-2 text-caption">{hint}</p>}
      </div>
    );
  }
  if (variant === 'tile') {
    return (
      <div className="rounded-xl border border-hairline bg-panel p-4 transition-colors hover:border-control sm:p-5">
        <p className="text-body-sm text-steel">{label}</p>
        <div className="mt-3">{number}</div>
        {hint && <p className="mt-2 text-caption text-steel">{hint}</p>}
      </div>
    );
  }
  return (
    <div>
      {number}
      <p className="mt-2 text-body-sm text-charcoal">{label}</p>
      {hint && <p className="text-caption text-steel">{hint}</p>}
    </div>
  );
}

/**
 * Batang bertumpuk selesai / sedang / belum. Saat disorot (kursor atau fokus) muncul rincian angkanya;
 * persentase juga tertulis di luar batang, jadi warna bukan satu-satunya pembawa arti.
 */
export function ProgressBar({ selesai, sedang, belum, label }: { selesai: number; sedang: number; belum: number; label: string }) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const [open, setOpen] = useState(false);
  const total = selesai + sedang + belum;
  const pct = (v: number) => (total ? (v / total) * 100 : 0);
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="img"
      aria-label={`${label}: ${selesai} selesai, ${sedang} sedang mengisi, ${belum} belum mengisi dari ${total}`}
      className="relative py-1.5"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <div className={cx('flex h-3 w-full overflow-hidden rounded-full bg-surface transition-[height] duration-200', open && 'h-4')}>
        {[
          [selesai, 'bg-success'],
          [sedang, 'bg-warn'],
        ].map(([v, cls], i) => (
          <span
            key={i}
            className={cx('h-full transition-[width] duration-700 ease-out motion-reduce:transition-none', cls as string)}
            style={{ width: visible ? `${pct(v as number)}%` : '0%', transitionDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
      {open && (
        <div aria-hidden className="absolute bottom-full left-0 z-10 mb-1 flex gap-3 whitespace-nowrap rounded-lg border border-hairline bg-panel-raised px-3 py-1.5 text-caption shadow-card">
          <span className="text-ink"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-success" />{selesai} selesai</span>
          <span className="text-ink"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-warn" />{sedang} sedang</span>
          <span className="text-steel">{belum} belum</span>
        </div>
      )}
    </div>
  );
}

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-caption text-charcoal">
      <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-success" />Selesai</li>
      <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full bg-warn" />Sedang mengisi</li>
      <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-full border border-control bg-surface" />Belum mengisi</li>
    </ul>
  );
}

export const percentText = (part: number, total: number) => (total ? `${id.format(Math.round((part / total) * 1000) / 10)}%` : '—');
