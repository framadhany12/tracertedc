import { ButtonHTMLAttributes, forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---------------------------------------------------------------- button

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';

// Pil penuh hanya di halaman publik; di dalam area masuk (.app-theme) tombol memakai radius sedang, pil dikhususkan untuk tab dan filter.
const variantClass: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary active:opacity-80 rounded-full [.app-theme_&]:rounded-md',
  accent: 'bg-brand-strong text-on-brand active:opacity-90 rounded-full [.app-theme_&]:rounded-md',
  secondary: 'border border-hairline text-ink bg-panel hover:bg-surface active:bg-surface rounded-full [.app-theme_&]:rounded-md',
  ghost: 'text-ink active:bg-surface rounded-md hover:bg-surface',
  danger: 'border border-error text-error bg-panel active:bg-error-soft rounded-full [.app-theme_&]:rounded-md',
};

/** Tab dan filter berbentuk pil; aktif = isian aksen. Chip hitungan di dalamnya memakai pillCountClass. */
export const pillClass = (active: boolean) => cx('rounded-full', active ? 'bg-brand-strong font-medium text-on-brand' : 'text-steel hover:bg-surface hover:text-ink');
export const pillCountClass = (active: boolean) => (active ? 'bg-on-brand text-brand-strong' : 'bg-surface text-steel');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', busy, disabled, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 px-5 text-body-sm font-medium transition-colors lg:min-h-10',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variantClass[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

export function ButtonLink({ to, variant = 'primary', className, children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 px-5 text-body-sm font-medium transition-colors lg:min-h-10',
        variantClass[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------- form

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}

export function Field({ label, hint, error, required, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-medium text-ink">
        {label}
        {required && <span className="ml-1 text-error" aria-hidden>*</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-caption text-steel">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-caption text-error">
          {error}
        </p>
      )}
    </div>
  );
}

// Fokus = border biru + cincin lembut; outline bawaan dimatikan karena cincin sudah memberi penanda ≥ 3:1.
const controlClass =
  'w-full rounded-md border border-hairline bg-canvas px-3.5 text-body-md text-ink shadow-subtle transition-[border-color,box-shadow] placeholder:text-muted hover:border-control focus:border-brand-strong focus:outline-none focus:ring-4 focus:ring-brand/20 disabled:cursor-not-allowed disabled:bg-surface disabled:text-steel aria-[invalid=true]:border-error aria-[invalid=true]:focus:ring-error/20 lg:text-body-sm';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(controlClass, 'min-h-11 lg:min-h-10', className)} {...rest} />;
});

/** Kolom cari dengan ikon kaca pembesar; label tetap wajib lewat id + <label> atau aria-label. */
export const SearchInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function SearchInput({ className, ...rest }, ref) {
  return (
    <div className={cx('relative', className)}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-steel">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m20 20-4.2-4.2" />
      </svg>
      <input ref={ref} type="search" className={cx(controlClass, 'min-h-11 pl-10 lg:min-h-10')} {...rest} />
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(controlClass, 'min-h-28 py-3', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cx(controlClass, 'select-chevron min-h-11 cursor-pointer pr-10 lg:min-h-10', className)} {...rest} />;
});

export function Checkbox({ label, hint, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded-xs border-control accent-[rgb(var(--brand-strong))]" {...rest} />
      <label htmlFor={id} className="cursor-pointer text-body-sm text-charcoal">
        <span className="font-medium text-ink">{label}</span>
        {hint && <span className="block text-caption text-steel">{hint}</span>}
      </label>
    </div>
  );
}

// ---------------------------------------------------------------- display

type Tone = 'neutral' | 'success' | 'warn' | 'error' | 'info';

const toneClass: Record<Tone, string> = {
  neutral: 'bg-surface text-slate',
  success: 'bg-success-soft text-success',
  warn: 'bg-warn-soft text-warn',
  error: 'bg-error-soft text-error',
  info: 'bg-tag-soft text-tag',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption font-semibold', toneClass[tone])}>{children}</span>;
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('rounded-xl border border-hairline bg-panel p-5 sm:p-6', className)}>{children}</section>;
}

/** Umpan balik di dalam halaman, bukan dialog. */
export function Notice({ tone = 'info', title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-start sm:justify-between', toneClass[tone])}>
      <div className="text-body-sm">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cx(title && 'mt-1', 'text-charcoal')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-hairline bg-panel px-6 py-10 text-center">
      <p className="text-h5 text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-body-sm text-steel">{children}</div>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <p role="status" className="py-10 text-center text-body-sm text-steel">
      Memuat {what}…
    </p>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Terjadi kesalahan.';
  return (
    <Notice tone="error" title="Data tidak bisa dimuat" action={retry && <Button variant="secondary" onClick={retry}>Coba lagi</Button>}>
      {message}
    </Notice>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="mb-1.5 text-body-sm font-medium text-brand-strong">{eyebrow}</p>}
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.5px] sm:text-[30px] [.app-theme_&]:text-[26px] sm:[.app-theme_&]:text-[34px]">{title}</h1>
        {children && <div className="mt-2 max-w-prose text-body-md text-steel">{children}</div>}
      </div>
      {/* Aksi tetap rapat di kanan pada layar lebar, tidak terdesak judul menjadi satu kolom sempit. */}
      {actions && <div className="flex flex-wrap gap-2 md:shrink-0 md:justify-end">{actions}</div>}
    </header>
  );
}

/**
 * Dialog modal berbasis <dialog>: fokus terkurung, Esc menutup, latar diredupkan browser.
 * Klik di luar panel juga menutup. `footer` untuk tombol aksi yang selalu terlihat.
 */
export function Modal({ open, onClose, title, description, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        'modal-panel m-auto w-[calc(100%-2rem)] rounded-xl border border-hairline bg-panel p-0 text-charcoal shadow-mockup backdrop:bg-black/50 backdrop:backdrop-blur-[2px]',
        size === 'lg' ? 'max-w-[880px]' : 'max-w-[560px]',
      )}
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-4rem)] flex-col">
          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-hairline-soft px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id={titleId} className="text-h5">{title}</h2>
              {description && <div className="mt-1 text-body-sm text-steel">{description}</div>}
            </div>
            <button type="button" onClick={onClose} aria-label="Tutup" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-steel hover:bg-surface hover:text-ink lg:h-9 lg:w-9">
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
          {footer && <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-hairline-soft bg-surface-soft px-5 py-3 sm:px-6">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

/** Pembungkus tabel data: border, latar panel, dan scroll horizontal di layar sempit. */
export function TableWrap({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('relative overflow-x-auto rounded-xl border border-hairline bg-panel', className)}>{children}</div>;
}

/** Pasangan label/nilai ringkas untuk detail. */
export function Meta({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-body-sm sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-steel">{k}</dt>
          <dd className="text-ink">{v || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="rounded-xs border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[13px] font-medium text-charcoal">{children}</span>;
}
