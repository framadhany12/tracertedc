import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '@tracer/shared';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { get, post } from '../lib/api';
import { useAuth } from '../lib/auth';
import { todayLabel } from '../lib/dayLabel';
import { badgeCounts, menuForUrl, NavCounts, unreadPerMenu } from '../lib/navBadges';
import { useRealtime } from '../lib/realtime';
import { useAccreditation } from '../lib/siteInfo';
import { Brand } from './Brand';
import { ErrorBoundary } from './ErrorBoundary';
import { HiredCelebration } from './HiredCelebration';
import { Icon } from './icons';
import { navFor, roleLabel } from './nav';
import { canSearch, SearchPalette, SearchTrigger } from './search/SearchPalette';
import { ThemeToggle } from './ThemeToggle';
import { cx } from './ui';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

type Counts = Record<'notifications' | 'messages', number>;

/** Path menu internal (tanpa tautan luar & tanpa menu yang punya badge khusus Notifikasi/Pesan). */
const menuPathsFor = (user: MeResponse) =>
  navFor(user)
    .flatMap((g) => g.items)
    .filter((i) => !i.href && !i.badge)
    .map((i) => i.to);

function NavList({ user, counts, menuBadges, compact }: { user: MeResponse; counts: Counts; menuBadges: Record<string, number>; compact: boolean }) {
  const accreditation = useAccreditation();
  return (
    <nav aria-label="Navigasi utama" className="flex flex-col gap-5">
      {navFor(user, { accreditationUrl: accreditation.data?.url }).map((group) => (
        <div key={group.title}>
          {compact ? <hr className="mx-3 mb-2 border-hairline-soft" /> : <p className="eyebrow px-3 pb-2">{group.title}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const count = item.badge ? counts[item.badge] : (menuBadges[item.to] ?? 0);
              if (item.href) {
                return (
                  <li key={item.to}>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={compact ? item.label : undefined}
                      className={cx(
                        'flex min-h-11 items-center gap-3 rounded-md text-body-sm text-steel transition-colors hover:bg-surface hover:text-ink lg:min-h-10',
                        compact ? 'justify-center px-0' : 'px-3',
                      )}
                    >
                      <Icon name={item.icon} className="h-5 w-5 shrink-0" />
                      <span className={compact ? 'sr-only' : 'flex-1 truncate'}>{item.label}</span>
                      {!compact && <Icon name="external" className="h-4 w-4 text-muted" />}
                      <span className="sr-only"> (membuka tab baru)</span>
                    </a>
                  </li>
                );
              }
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/rekrutmen' || item.to === '/perusahaan'}
                    title={compact ? item.label : undefined}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex min-h-11 items-center gap-3 rounded-md text-body-sm transition-colors lg:min-h-10',
                        compact ? 'justify-center px-0' : 'px-3',
                        isActive ? 'bg-brand-strong font-medium text-on-brand' : 'text-steel hover:bg-surface hover:text-ink',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="sr-only">Halaman saat ini: </span>}
                        <Icon name={item.icon} className="h-5 w-5 shrink-0" />
                        <span className={compact ? 'sr-only' : 'flex-1 truncate'}>{item.label}</span>
                        {item.locked ? (
                          compact ? (
                            <span className="sr-only">, terkunci</span>
                          ) : (
                            <>
                              <Icon name="lock" className={cx('h-4 w-4', isActive ? 'text-on-brand' : 'text-muted')} />
                              <span className="sr-only">, terkunci</span>
                            </>
                          )
                        ) : count > 0 ? (
                          <span
                            className={cx(
                              'rounded-full text-caption font-semibold leading-5',
                              isActive ? 'bg-on-brand text-brand-strong' : 'bg-primary text-on-primary',
                              compact ? 'absolute right-1.5 top-1.5 min-w-[18px] px-1 text-center text-[11px] leading-[18px]' : 'px-2',
                            )}
                            aria-label={item.badge ? `${count} belum dibaca` : `${count} perlu dilihat atau ditindaklanjuti`}
                          >
                            {count > 99 ? '99+' : count}
                          </span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function UserCard({ user, compact, onLogout }: { user: MeResponse; compact: boolean; onLogout: () => void }) {
  return (
    <div className={cx('flex items-center gap-3 rounded-xl border border-hairline-soft bg-panel-raised', compact ? 'flex-col p-2' : 'p-2.5')}>
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-caption font-semibold text-brand-deep">
        {initials(user.name)}
      </span>
      {!compact && (
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-body-sm font-medium text-ink">{user.name}</span>
          <span className="block truncate text-caption text-steel">{roleLabel[user.role]}</span>
        </span>
      )}
      <button
        type="button"
        onClick={onLogout}
        aria-label="Keluar"
        title="Keluar"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-steel hover:bg-surface hover:text-ink lg:h-9 lg:w-9"
      >
        <Icon name="logout" className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

const COLLAPSE_KEY = 'tracer-sidebar-ringkas';

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  useRealtime();

  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => get<{ unread: number }>('/notifications'),
    refetchInterval: 60_000,
    enabled: !!user && !user.twoFactorSetupRequired && !user.mustChangePassword,
  });
  // Badge per menu sidebar (lihat lib/navBadges): pending hilang setelah dieksekusi, notifikasi setelah menu dilihat.
  const queryClient = useQueryClient();
  const navCountsEnabled = !!user && !user.twoFactorSetupRequired && !user.mustChangePassword;
  const navCounts = useQuery({
    queryKey: ['nav-counts'],
    queryFn: () => get<NavCounts>('/notifications/nav-counts'),
    refetchInterval: 60_000,
    enabled: navCountsEnabled,
  });
  const menuPaths = user ? menuPathsFor(user) : [];
  const menuKey = menuPaths.join('|');
  // Aksi apa pun yang berhasil (terima undangan, tinjau pelamar, verifikasi, …) bisa mengubah angka pending.
  useEffect(() => {
    if (!navCountsEnabled) return;
    return queryClient.getMutationCache().subscribe((e) => {
      if (e.type === 'updated' && e.action.type === 'success') queryClient.invalidateQueries({ queryKey: ['nav-counts'] });
    });
  }, [queryClient, navCountsEnabled]);
  // Pindah halaman: muat ulang angka, lalu tandai notifikasi menu yang sedang dibuka sebagai sudah dilihat.
  useEffect(() => {
    if (navCountsEnabled) queryClient.invalidateQueries({ queryKey: ['nav-counts'] });
  }, [location.pathname, queryClient, navCountsEnabled]);
  useEffect(() => {
    if (!navCounts.data) return;
    const paths = menuKey ? menuKey.split('|') : [];
    const menu = menuForUrl(location.pathname, paths);
    if (!menu || !unreadPerMenu(navCounts.data.unreadByUrl, paths)[menu]) return;
    post('/notifications/read-path', { path: menu })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['nav-counts'] });
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      })
      .catch(() => undefined);
  }, [location.pathname, navCounts.data, menuKey, queryClient]);

  const chatEnabled = user?.role === 'alumni' || user?.role === 'employer';
  const conversations = useQuery({
    queryKey: ['conversations'],
    queryFn: () => get<{ unread: number }[]>('/conversations'),
    refetchInterval: 60_000,
    enabled: chatEnabled && !user?.mustChangePassword,
  });

  const [searchOpen, setSearchOpen] = useState(false);
  const searchAllowed = canSearch(user);
  useEffect(() => {
    if (!searchAllowed) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchAllowed]);

  useEffect(() => setDrawer(false), [location.pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const toggleCompact = () =>
    setCompact((v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1');
      } catch {
        // Tanpa penyimpanan, pilihan hanya berlaku sampai halaman dimuat ulang.
      }
      return !v;
    });

  if (!user) return null;
  const counts: Counts = {
    notifications: notifications.data?.unread ?? 0,
    messages: conversations.data?.reduce((n, c) => n + c.unread, 0) ?? 0,
  };
  // Tindakan yang sudah diketahui klien: kuesioner tracer dan profil wajib alumni.
  const clientPending: Record<string, number> =
    user.role === 'alumni' ? { '/tracer': user.tracerCompleted === false ? 1 : 0, '/profil': user.profileCompleted === false ? 1 : 0 } : {};
  const menuBadges = badgeCounts(navCounts.data, menuPaths, clientPending);
  const onLogout = async () => {
    await logout();
    navigate('/masuk');
  };

  return (
    <div className="app-theme min-h-screen bg-page">
      <a href="#konten" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-panel focus:px-4 focus:py-2">
        Lewati ke konten
      </a>

      <div className={cx('lg:grid', compact ? 'lg:grid-cols-[76px_minmax(0,1fr)]' : 'lg:grid-cols-[256px_minmax(0,1fr)]')}>
        <aside className="sticky top-0 hidden h-screen flex-col border-r border-hairline-soft bg-sidebar lg:flex">
          <div className={cx('flex h-16 shrink-0 items-center', compact ? 'justify-center' : 'px-5')}>
            <Link to="/" aria-label="Tracer Study Politeknik TEDC, ke beranda" className="rounded-sm">
              {compact ? <img src="/logo-tedc.png" alt="" width={30} height={30} className="rounded-xs" /> : <Brand />}
            </Link>
          </div>
          <div className={cx('min-h-0 flex-1 overflow-y-auto py-3', compact ? 'px-2' : 'px-3')}>
            <NavList user={user} counts={counts} menuBadges={menuBadges} compact={compact} />
          </div>
          <div className={cx('flex shrink-0 flex-col gap-2 border-t border-hairline-soft py-3', compact ? 'px-2' : 'px-3')}>
            <button
              type="button"
              onClick={toggleCompact}
              aria-pressed={compact}
              title={compact ? 'Lebarkan sidebar' : undefined}
              className={cx('flex min-h-10 items-center gap-3 rounded-md text-body-sm text-steel hover:bg-surface hover:text-ink', compact ? 'justify-center' : 'px-3')}
            >
              <Icon name={compact ? 'expand' : 'collapse'} className="h-[18px] w-[18px]" />
              <span className={compact ? 'sr-only' : undefined}>{compact ? 'Lebarkan sidebar' : 'Ringkas sidebar'}</span>
            </button>
            <UserCard user={user} compact={compact} onLogout={onLogout} />
          </div>
        </aside>

        <div className="min-w-0">
          {user.impersonatedBy && <ImpersonationBanner name={user.name} by={user.impersonatedBy.name} />}
          <header className="sticky top-0 z-30 border-b border-hairline-soft bg-page/85 backdrop-blur supports-[backdrop-filter]:bg-page/70">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
              <div className="flex items-center gap-2 lg:hidden">
                <button
                  type="button"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface"
                  aria-expanded={drawer}
                  aria-controls="drawer-nav"
                  aria-label={drawer ? 'Tutup menu' : 'Buka menu'}
                  onClick={() => setDrawer((v) => !v)}
                >
                  <Icon name={drawer ? 'close' : 'menu'} />
                </button>
                {/* Di bawah 400 px logo disembunyikan supaya tombol menu, cari, tema, dan notifikasi tetap 44 px; logo ada di laci menu. */}
                <Link to="/" aria-label="Tracer Study Politeknik TEDC, ke beranda" className="hidden min-h-11 min-w-11 shrink-0 items-center justify-center rounded-sm min-[400px]:flex">
                  <img src="/logo-tedc.png" alt="" width={28} height={28} className="rounded-xs sm:hidden" />
                  <Brand className="hidden sm:inline-flex" />
                </Link>
              </div>
              <p className="hidden min-w-0 flex-1 truncate text-body-sm text-steel lg:block">
                <span className="text-ink">{todayLabel(new Date())}</span>
                {' · '}
                {roleLabel[user.role]}
                {user.role === 'admin_tracer' && user.adminScope && ` · cakupan ${user.adminScope === 'universitas' ? 'universitas' : 'jurusan'}`}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <SearchTrigger onOpen={() => setSearchOpen(true)} />
                <ThemeToggle />
                {!user.twoFactorSetupRequired && !user.mustChangePassword && (
                  <Link
                    to="/notifikasi"
                    aria-label={counts.notifications ? `Notifikasi, ${counts.notifications} belum dibaca` : 'Notifikasi'}
                    className="relative flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-panel text-steel hover:text-ink lg:h-9 lg:w-9"
                  >
                    <Icon name="bell" className="h-[18px] w-[18px]" />
                    {counts.notifications > 0 && (
                      <span aria-hidden className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] font-semibold leading-[18px] text-on-primary">
                        {counts.notifications > 9 ? '9+' : counts.notifications}
                      </span>
                    )}
                  </Link>
                )}
                <span className="hidden items-center gap-2 rounded-full border border-hairline bg-panel py-1 pl-1 pr-3 xl:flex">
                  <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-caption font-semibold text-brand-deep">
                    {initials(user.name)}
                  </span>
                  <span className="max-w-[160px] truncate text-body-sm text-ink">{user.name}</span>
                </span>
              </div>
            </div>
          </header>

          {searchAllowed && <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />}

          {drawer && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <button type="button" aria-label="Tutup menu" className="drawer-scrim absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
              <div id="drawer-nav" className="drawer-panel relative flex h-full w-[min(320px,85vw)] flex-col border-r border-hairline bg-sidebar">
                <div className="flex h-16 shrink-0 items-center justify-between px-4">
                  <Brand />
                  <button type="button" aria-label="Tutup menu" onClick={() => setDrawer(false)} className="flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface">
                    <Icon name="close" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                  <NavList user={user} counts={counts} menuBadges={menuBadges} compact={false} />
                </div>
                <div className="border-t border-hairline-soft p-3">
                  <UserCard user={user} compact={false} onLogout={onLogout} />
                </div>
              </div>
            </div>
          )}

          <main id="konten" className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">
            <ErrorBoundary key={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
          {user.role === 'alumni' && !user.mustChangePassword && <HiredCelebration />}
        </div>
      </div>
    </div>
  );
}

/** Penanda jelas saat super admin / admin universitas sedang "login as" akun admin jurusan/prodi. */
function ImpersonationBanner({ name, by }: { name: string; by: string }) {
  const { stopImpersonation } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div role="status" className="flex flex-col gap-2 border-b border-hairline bg-warn-soft px-4 py-2 text-body-sm text-ink sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
      <p>
        <strong>Login as:</strong> Anda ({by}) sedang memakai akun <strong>{name}</strong>. Semua aksi tercatat atas nama Anda.
        {error && <span className="ml-2 text-error">{error}</span>}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await stopImpersonation();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-md border border-ink/30 bg-canvas px-3 font-medium text-ink hover:bg-surface disabled:opacity-60"
      >
        {busy ? 'Mengembalikan…' : 'Kembali ke akun saya'}
      </button>
    </div>
  );
}
