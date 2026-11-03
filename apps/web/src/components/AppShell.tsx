import { useQuery } from '@tanstack/react-query';
import type { MeResponse } from '@tracer/shared';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { get } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import { Brand } from './Brand';
import { Icon, IconName } from './icons';
import { ThemeToggle } from './ThemeToggle';
import { cx } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  locked?: boolean;
  badge?: 'notifications' | 'messages';
}

type NavGroup = { title: string; items: NavItem[] };

function navFor(user: MeResponse): NavGroup[] {
  const account: NavGroup = { title: 'Akun', items: [{ to: '/notifikasi', label: 'Notifikasi', icon: 'bell', badge: 'notifications' }] };
  if (user.twoFactorSetupRequired || user.mustChangePassword) return [{ title: 'Akun', items: [{ to: '/keamanan', label: 'Keamanan akun', icon: 'lock' }] }];

  if (user.role === 'alumni') {
    const locked = !user.tracerCompleted;
    return [
      {
        title: 'Kewajiban',
        items: [
          { to: '/beranda', label: 'Beranda', icon: 'home' },
          { to: '/tracer', label: 'Tracer study', icon: 'clipboard' },
        ],
      },
      {
        title: 'Karier',
        items: [
          { to: '/lowongan', label: 'Lowongan', icon: 'briefcase', locked },
          { to: '/undangan', label: 'Undangan perusahaan', icon: 'inbox', locked },
          { to: '/lamaran', label: 'Lamaran saya', icon: 'send', locked },
          { to: '/pesan', label: 'Pesan', icon: 'chat', badge: 'messages' },
          { to: '/karier', label: 'Riwayat karier', icon: 'timeline' },
          { to: '/profil', label: 'Profil & dokumen', icon: 'user' },
        ],
      },
      { ...account, items: [...account.items, { to: '/privasi', label: 'Privasi data', icon: 'shield' }] },
    ];
  }
  if (user.role === 'employer') {
    const locked = user.companyStatus !== 'approved';
    return [
      { title: 'Perusahaan', items: [{ to: '/perusahaan', label: 'Profil & verifikasi', icon: 'building' }] },
      {
        title: 'Rekrutmen',
        items: [
          { to: '/rekrutmen', label: 'Lowongan & pelamar', icon: 'briefcase', locked },
          { to: '/rekrutmen/talenta', label: 'Cari talenta', icon: 'users', locked },
          { to: '/pesan', label: 'Pesan', icon: 'chat', badge: 'messages' },
        ],
      },
      account,
    ];
  }

  const univ = user.adminScope === 'universitas';
  const groups: NavGroup[] = [
    {
      title: 'Tracer study',
      items: [
        { to: '/admin/statistik', label: 'Dasbor statistik', icon: 'chart' },
        { to: '/admin/monitoring', label: 'Monitoring pengisian', icon: 'activity' },
        ...(univ
          ? [
              { to: '/admin/periode', label: 'Periode', icon: 'calendar' as const },
              { to: '/admin/kuesioner', label: 'Kuesioner', icon: 'list' as const },
            ]
          : []),
        { to: '/admin/ekspor', label: 'Ekspor data', icon: 'download' },
      ],
    },
    {
      title: 'Alumni',
      items: [
        { to: '/admin/alumni', label: 'Data & akun alumni', icon: 'database' },
        { to: '/admin/impor', label: 'Impor data', icon: 'upload' },
      ],
    },
    ...(univ
      ? [
          {
            title: 'Mitra',
            items: [
              { to: '/admin/perusahaan', label: 'Verifikasi perusahaan', icon: 'check' as const },
              { to: '/admin/laporan-pesan', label: 'Laporan pesan', icon: 'flag' as const },
            ],
          },
        ]
      : []),
  ];
  if (user.role === 'super_admin') {
    groups.push({
      title: 'Sistem',
      items: [
        { to: '/super/dasbor', label: 'Kesehatan sistem', icon: 'server' },
        { to: '/super/jurusan', label: 'Jurusan', icon: 'building' },
        { to: '/super/master', label: 'Master data', icon: 'sliders' },
        { to: '/super/admin', label: 'Admin & cakupan', icon: 'key' },
        { to: '/super/pengaturan', label: 'Pengaturan & template', icon: 'settings' },
        { to: '/super/pemetaan-ekspor', label: 'Pemetaan ekspor', icon: 'map' },
        { to: '/super/audit', label: 'Log audit', icon: 'scroll' },
      ],
    });
  }
  return [...groups, { ...account, items: [...account.items, { to: '/keamanan', label: 'Keamanan akun', icon: 'lock' }] }];
}

const roleLabel: Record<MeResponse['role'], string> = {
  super_admin: 'Super Admin',
  admin_tracer: 'Admin Tracer',
  alumni: 'Alumni',
  employer: 'Perusahaan',
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

type Counts = Record<'notifications' | 'messages', number>;

function NavList({ user, counts, compact }: { user: MeResponse; counts: Counts; compact: boolean }) {
  return (
    <nav aria-label="Navigasi utama" className="flex flex-col gap-5">
      {navFor(user).map((group) => (
        <div key={group.title}>
          {compact ? <hr className="mx-3 mb-2 border-hairline-soft" /> : <p className="eyebrow px-3 pb-2">{group.title}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const count = item.badge ? counts[item.badge] : 0;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/rekrutmen'}
                    title={compact ? item.label : undefined}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex min-h-11 items-center gap-3 rounded-md text-body-sm transition-colors lg:min-h-10',
                        compact ? 'justify-center px-0' : 'px-3',
                        isActive ? 'bg-brand-soft font-medium text-brand-deep' : 'text-steel hover:bg-surface hover:text-ink',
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
                              <Icon name="lock" className="h-4 w-4 text-muted" />
                              <span className="sr-only">, terkunci</span>
                            </>
                          )
                        ) : count > 0 ? (
                          <span
                            className={cx(
                              'rounded-full bg-primary text-caption font-semibold leading-5 text-on-primary',
                              compact ? 'absolute right-1.5 top-1.5 min-w-[18px] px-1 text-center text-[11px] leading-[18px]' : 'px-2',
                            )}
                            aria-label={`${count} belum dibaca`}
                          >
                            {count}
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
  const chatEnabled = user?.role === 'alumni' || user?.role === 'employer';
  const conversations = useQuery({
    queryKey: ['conversations'],
    queryFn: () => get<{ unread: number }[]>('/conversations'),
    refetchInterval: 60_000,
    enabled: chatEnabled && !user?.mustChangePassword,
  });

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
  const onLogout = async () => {
    await logout();
    navigate('/masuk');
  };

  return (
    <div className="min-h-screen bg-page">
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
            <NavList user={user} counts={counts} compact={compact} />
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
          <header className="sticky top-0 z-30 border-b border-hairline-soft bg-page/85 backdrop-blur supports-[backdrop-filter]:bg-page/70">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
              <div className="flex items-center gap-2 lg:hidden">
                <button
                  type="button"
                  className="flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface"
                  aria-expanded={drawer}
                  aria-controls="drawer-nav"
                  aria-label={drawer ? 'Tutup menu' : 'Buka menu'}
                  onClick={() => setDrawer((v) => !v)}
                >
                  <Icon name={drawer ? 'close' : 'menu'} />
                </button>
                <Link to="/" aria-label="Tracer Study Politeknik TEDC, ke beranda" className="rounded-sm">
                  <img src="/logo-tedc.png" alt="" width={28} height={28} className="rounded-xs sm:hidden" />
                  <Brand className="hidden sm:inline-flex" />
                </Link>
              </div>
              <p className="hidden text-body-sm text-steel lg:block">
                {roleLabel[user.role]}
                {user.role === 'admin_tracer' && user.adminScope && ` · cakupan ${user.adminScope === 'universitas' ? 'universitas' : 'jurusan'}`}
              </p>
              <div className="flex items-center gap-2">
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
              </div>
            </div>
          </header>

          {drawer && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <button type="button" aria-label="Tutup menu" className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
              <div id="drawer-nav" className="relative flex h-full w-[min(320px,85vw)] flex-col border-r border-hairline bg-sidebar">
                <div className="flex h-16 shrink-0 items-center justify-between px-4">
                  <Brand />
                  <button type="button" aria-label="Tutup menu" onClick={() => setDrawer(false)} className="flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-surface">
                    <Icon name="close" />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                  <NavList user={user} counts={counts} compact={false} />
                </div>
                <div className="border-t border-hairline-soft p-3">
                  <UserCard user={user} compact={false} onLogout={onLogout} />
                </div>
              </div>
            </div>
          )}

          <main id="konten" className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
