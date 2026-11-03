import { cx } from './ui';

export const APP_NAME = 'Tracer Study Politeknik TEDC';

/** Logo resmi + nama aplikasi. Teks di sebelahnya sudah menamai, jadi alt logo dikosongkan. */
export function Brand({ size = 'sm', className }: { size?: 'sm' | 'lg'; className?: string }) {
  const img = size === 'lg' ? 48 : 28;
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <img src="/logo-tedc.png" alt="" width={img} height={img} className="shrink-0 rounded-xs" />
      <span className="leading-tight">
        <span className={cx('block font-semibold tracking-tight text-ink', size === 'lg' ? 'text-h5' : 'text-body-sm')}>Tracer Study</span>
        <span className={cx('block text-steel', size === 'lg' ? 'text-body-sm' : 'text-caption')}>Politeknik TEDC</span>
      </span>
    </span>
  );
}
