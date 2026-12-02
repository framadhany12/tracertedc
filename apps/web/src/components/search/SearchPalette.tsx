import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { sourcesFor, type SearchGroup, type SearchHit, type SearchSource } from '../../lib/globalSearch';
import { Icon } from '../icons';
import { Button, cx } from '../ui';
import { useGlobalSearch } from './useGlobalSearch';

const NOUN: Record<SearchGroup, string> = { Halaman: 'halaman', Lowongan: 'lowongan', Alumni: 'alumni', Perusahaan: 'perusahaan' };
const SOURCE_NOUN: Record<SearchSource, string> = { jobs: 'lowongan', employerJobs: 'lowongan', alumni: 'alumni', companies: 'perusahaan' };

/** Hanya akun yang sudah boleh memakai aplikasi yang melihat pencarian. */
export const canSearch = (user: { twoFactorSetupRequired?: boolean; mustChangePassword?: boolean } | null | undefined) => !!user && !user.twoFactorSetupRequired && !user.mustChangePassword;

export function SearchTrigger({ onOpen }: { onOpen: () => void }) {
  const { user } = useAuth();
  if (!user || !canSearch(user)) return null;
  const label = `Cari ${['halaman', ...sourcesFor(user).map((s) => SOURCE_NOUN[s])].join(', ')}`;
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-9 w-[200px] items-center gap-2 xl:w-[280px] rounded-md border border-hairline bg-panel px-3 text-left text-body-sm text-steel transition-colors hover:border-control hover:text-ink lg:flex"
      >
        <Icon name="search" className="h-[18px] w-[18px] shrink-0" />
        <span className="flex-1 truncate">{label}</span>
        <kbd className="rounded-xs border border-hairline bg-surface px-1.5 font-mono text-[11px] text-steel">Ctrl K</kbd>
      </button>
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-panel text-steel hover:text-ink lg:hidden"
      >
        <Icon name="search" className="h-[18px] w-[18px]" />
      </button>
    </>
  );
}

export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Pencarian"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="modal-panel mx-auto mb-auto mt-[10vh] w-[calc(100%-2rem)] max-w-[640px] rounded-xl border border-hairline bg-panel p-0 text-charcoal shadow-mockup backdrop:bg-black/50 max-sm:m-0 max-sm:h-full max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
    >
      {open && <PaletteBody onClose={onClose} />}
    </dialog>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [raw, setRaw] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const uid = useId();
  const listId = `${uid}-list`;
  const optionId = (i: number) => `${uid}-opt-${i}`;
  const { active, pages, sections, settled } = useGlobalSearch(user!, raw);

  // Urutan di layar: grup data lebih dulu saat mencari, halaman terakhir. Satu daftar datar untuk panah dan Enter.
  const groups = useMemo(() => {
    const data = sections.map((s) => ({ id: s.source, label: s.group, status: s.status, hits: s.hits, retry: s.retry }));
    const pageGroup = { id: 'pages', label: 'Halaman' as SearchGroup, status: 'ready' as const, hits: pages, retry: () => {} };
    return active ? [...data, pageGroup] : [pageGroup];
  }, [active, sections, pages]);
  const options = useMemo(() => groups.flatMap((g) => g.hits), [groups]);
  const current = Math.min(activeIndex, Math.max(options.length - 1, 0));

  useEffect(() => setActiveIndex(0), [raw]);
  useEffect(() => {
    document.getElementById(optionId(current))?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const choose = (hit: SearchHit | undefined) => {
    if (!hit) return;
    navigate(hit.to);
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(options.length ? (current + 1) % options.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(options.length ? (current - 1 + options.length) % options.length : 0);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(options.length - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Daftar masih bergeser (data belum datang): Enter yang terlalu cepat akan membuka hasil yang salah.
      if (settled) choose(options[current]);
    }
  };

  const sourceNouns = user ? sourcesFor(user).map((s) => SOURCE_NOUN[s]) : [];
  const total = options.length;
  let flat = -1;

  return (
    <div className="flex max-h-[min(640px,80vh)] flex-col max-sm:max-h-full max-sm:h-full">
      <div className="flex items-center gap-2 border-b border-hairline-soft px-3 py-2">
        <Icon name="search" className="h-5 w-5 shrink-0 text-steel" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Cari"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={total ? optionId(current) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          placeholder="Ketik untuk mencari"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-11 flex-1 bg-transparent text-body-md text-ink placeholder:text-muted focus:outline-none"
        />
        <button type="button" onClick={onClose} aria-label="Tutup pencarian" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-steel hover:bg-surface hover:text-ink">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {!active && sourceNouns.length > 0 && (
          <p role="status" className="px-3 py-2 text-caption text-steel">
            Ketik sedikitnya 2 huruf untuk mencari {sourceNouns.join(', ')}.
          </p>
        )}
        <div id={listId} role="listbox" aria-label="Hasil pencarian">
          {groups.map((g) => (
            <div key={g.id} role="group" aria-labelledby={`${uid}-g-${g.id}`} className="mb-2">
              <p id={`${uid}-g-${g.id}`} className="eyebrow px-3 pb-1 pt-2">
                {g.label}
              </p>
              {g.status === 'loading' && (
                <p role="presentation" className="px-3 py-2 text-body-sm text-steel">
                  Mencari {NOUN[g.label]}…
                </p>
              )}
              {g.status === 'error' && (
                <div role="presentation" className="flex items-center justify-between gap-3 px-3 py-1 text-body-sm text-error">
                  <span>Gagal memuat {NOUN[g.label]}.</span>
                  <Button variant="ghost" onClick={g.retry}>
                    Coba lagi
                  </Button>
                </div>
              )}
              {g.status === 'ready' && g.hits.length === 0 && (
                <p role="presentation" className="px-3 py-2 text-body-sm text-steel">
                  {g.id === 'pages' && !raw.trim() ? 'Tidak ada halaman.' : `Tidak ada ${NOUN[g.label]} yang cocok dengan “${raw.trim()}”.`}
                </p>
              )}
              {g.hits.map((hit) => {
                flat += 1;
                const i = flat;
                const selected = i === current;
                return (
                  <div
                    key={hit.key}
                    id={optionId(i)}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => selected || setActiveIndex(i)}
                    onClick={() => choose(hit)}
                    className={cx('flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2', selected ? 'bg-brand-strong text-on-brand' : 'text-ink hover:bg-surface')}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-body-sm font-medium">{hit.title}</span>
                      {hit.subtitle && <span className={cx('block truncate text-caption', selected ? 'text-on-brand' : 'text-steel')}>{hit.subtitle}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {active ? `${total} hasil` : ''}
      </p>
      <p className="hidden border-t border-hairline-soft px-4 py-2 text-caption text-steel sm:block">Panah memilih, Enter membuka, Esc menutup.</p>
    </div>
  );
}
