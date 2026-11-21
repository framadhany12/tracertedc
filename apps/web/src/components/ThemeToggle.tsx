import { ThemeMode, useTheme } from '../lib/theme';
import { Icon, IconName } from './icons';
import { cx } from './ui';

const OPTIONS: { mode: ThemeMode; label: string; icon: IconName }[] = [
  { mode: 'light', label: 'Terang', icon: 'sun' },
  { mode: 'dark', label: 'Gelap', icon: 'moon' },
  { mode: 'system', label: 'Ikuti sistem', icon: 'monitor' },
];

/** Tiga pilihan tema sebagai radio group; ikon saja, nama ada di aria-label dan title. */
export function ThemeToggle({ className }: { className?: string }) {
  const { mode, setMode } = useTheme();
  return (
    <div role="radiogroup" aria-label="Tema tampilan" className={cx('inline-flex rounded-full border border-hairline bg-panel p-0.5', className)}>
      {OPTIONS.map((o) => {
        const active = mode === o.mode;
        return (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.label}
            title={o.label}
            onClick={() => setMode(o.mode)}
            className={cx(
              'flex h-11 w-11 items-center justify-center rounded-full transition-colors lg:h-8 lg:w-8',
              active ? 'bg-brand-strong text-on-brand' : 'text-steel hover:bg-surface hover:text-ink',
            )}
          >
            <Icon name={o.icon} className="h-[18px] w-[18px]" />
          </button>
        );
      })}
    </div>
  );
}
