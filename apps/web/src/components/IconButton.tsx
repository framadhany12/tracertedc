import { ButtonHTMLAttributes, ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Icon, IconName } from './icons';
import { cx } from './ui';

/** neutral: aksi biasa · danger: merusak (hapus, suspend) · primary: aksi yang sedang ditunggu (tinjau, ajukan). */
type Tone = 'neutral' | 'danger' | 'primary';

const toneClass: Record<Tone, string> = {
  neutral: 'text-steel hover:bg-surface hover:text-ink',
  danger: 'text-error hover:bg-error-soft',
  primary: 'bg-brand-soft text-brand-deep hover:bg-brand-strong hover:text-on-brand',
};
const baseClass = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-colors lg:h-9 lg:w-9';

/**
 * Tooltip untuk tombol/tautan ikon: tampil saat disorot kursor atau difokus keyboard, tutup dengan Esc.
 * Dirender lewat portal dengan posisi fixed supaya tidak terpotong wadah tabel yang bisa digulir.
 */
function useTooltip<T extends HTMLElement>(label: string) {
  const ref = useRef<T>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    // Tampil di atas; pindah ke bawah bila terlalu dekat tepi atas layar.
    const below = r.top < 44;
    setPos({ top: below ? r.bottom + 6 : r.top - 6, left: r.left + r.width / 2, below });
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  const handlers = {
    ref,
    'aria-label': label,
    'aria-describedby': open ? id : undefined,
    onMouseEnter: () => setOpen(true),
    onMouseLeave: () => setOpen(false),
    onFocus: () => setOpen(true),
    onBlur: () => setOpen(false),
    onKeyDown: (e: { key: string }) => e.key === 'Escape' && setOpen(false),
  };

  const tip: ReactNode =
    open && pos
      ? createPortal(
          <div
            id={id}
            role="tooltip"
            style={{ top: pos.top, left: pos.left }}
            className={cx(
              'pointer-events-none fixed z-[60] -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-caption font-medium text-canvas shadow-lg',
              !pos.below && '-translate-y-full',
            )}
          >
            {label}
          </div>,
          document.body,
        )
      : null;

  return { handlers, tip, close: () => setOpen(false) };
}

/**
 * Tombol ikon dengan keterangan saat disorot. Keterangan juga menjadi nama aksesibel tombol,
 * jadi pembaca layar tetap membacakan aksinya.
 */
export function IconButton({
  icon,
  label,
  tone = 'neutral',
  busy,
  disabled,
  className,
  onClick,
  ...rest
}: { icon: IconName; label: string; tone?: Tone; busy?: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'>) {
  const { handlers, tip, close } = useTooltip<HTMLButtonElement>(label);
  const inactive = disabled || busy;
  return (
    <>
      <button
        type="button"
        {...handlers}
        // aria-disabled (bukan disabled) supaya tombol tetap bisa disorot/difokus dan tooltip alasannya tetap tampil.
        aria-disabled={inactive || undefined}
        aria-busy={busy || undefined}
        className={cx(baseClass, inactive ? 'cursor-not-allowed opacity-40' : toneClass[tone], inactive && 'text-steel', className)}
        onClick={(e) => {
          // Tutup tooltip supaya tidak tertinggal saat aksi membuka modal.
          close();
          if (inactive) return e.preventDefault();
          onClick?.(e);
        }}
        {...rest}
      >
        <Icon name={busy ? 'activity' : icon} className={cx('h-[18px] w-[18px]', busy && 'animate-pulse')} />
      </button>
      {tip}
    </>
  );
}

/** Versi tautan (navigasi di dalam aplikasi) dengan tampilan & tooltip yang sama. */
export function IconLink({ to, icon, label, tone = 'neutral', className }: { to: string; icon: IconName; label: string; tone?: Tone; className?: string }) {
  const { handlers, tip } = useTooltip<HTMLAnchorElement>(label);
  return (
    <>
      <Link to={to} {...handlers} className={cx(baseClass, toneClass[tone], className)}>
        <Icon name={icon} className="h-[18px] w-[18px]" />
      </Link>
      {tip}
    </>
  );
}

/** Tautan ikon ke halaman di tab baru (mis. halaman publik Loker/Seminar). */
export function IconAnchor({ href, icon, label, tone = 'neutral', className }: { href: string; icon: IconName; label: string; tone?: Tone; className?: string }) {
  const { handlers, tip } = useTooltip<HTMLAnchorElement>(`${label} (tab baru)`);
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer" {...handlers} className={cx(baseClass, toneClass[tone], className)}>
        <Icon name={icon} className="h-[18px] w-[18px]" />
      </a>
      {tip}
    </>
  );
}

/** Wadah aksi baris: ikon rapat, satu baris, dan rata kanan (tidak terlipat walau sel tabel menyempit). */
export function RowActions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('flex flex-nowrap items-center justify-end gap-1', className)}>{children}</div>;
}
