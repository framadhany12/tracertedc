import { ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Brand } from '../../components/Brand';
import { ThemeToggle } from '../../components/ThemeToggle';
import { ButtonLink, cx } from '../../components/ui';
import { homePathFor, useAuth } from '../../lib/auth';

const links = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/statistik', label: 'Statistik' },
  { to: '/daftar-perusahaan', label: 'Untuk perusahaan' },
];

export function PublicLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);

  const cta = user ? <ButtonLink to={homePathFor(user)}>Buka dasbor</ButtonLink> : <ButtonLink to="/masuk">Masuk</ButtonLink>;

  return (
    <div className="min-h-screen bg-canvas">
      <a href="#konten" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-canvas focus:px-4 focus:py-2">
        Lewati ke konten
      </a>
      <header className="sticky top-0 z-30 border-b border-hairline-soft bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/80">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" aria-label="Tracer Study Politeknik TEDC, beranda" className="rounded-sm">
            <Brand />
          </Link>
          <nav aria-label="Navigasi publik" className="hidden items-center gap-1 md:flex">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) => cx('flex min-h-11 items-center rounded-md px-4 text-body-sm lg:min-h-10', isActive ? 'font-medium text-ink' : 'text-steel hover:text-ink')}
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            <ThemeToggle />
            {cta}
          </div>
          <button
            type="button"
            className="flex min-h-11 items-center rounded-md px-3 text-body-sm font-medium text-ink hover:bg-surface md:hidden"
            aria-expanded={open}
            aria-controls="public-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Tutup' : 'Menu'}
          </button>
        </div>
        {open && (
          <nav id="public-menu" aria-label="Navigasi publik" className="border-t border-hairline-soft px-4 pb-4 md:hidden">
            <ul className="flex flex-col">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end} className={({ isActive }) => cx('flex min-h-11 items-center text-body-md', isActive ? 'font-medium text-ink' : 'text-steel')}>
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between gap-3">
              {cta}
              <ThemeToggle />
            </div>
          </nav>
        )}
      </header>

      <main id="konten">{children}</main>

      <footer className="border-t border-hairline-soft">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <Brand />
            <p className="mt-3 text-body-sm text-steel">
              Penelusuran lulusan Politeknik TEDC untuk pelaporan Kemdiktisaintek, evaluasi kurikulum, dan penyaluran kerja alumni.
            </p>
          </div>
          <nav aria-label="Tautan bawah">
            <ul className="flex flex-col gap-1 text-body-sm sm:flex-row sm:gap-6">
              <li><Link to="/statistik" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Statistik</Link></li>
              <li><Link to="/masuk" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Masuk</Link></li>
              <li><Link to="/lupa-sandi" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Minta tautan aktivasi</Link></li>
              <li><Link to="/daftar-perusahaan" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Daftarkan perusahaan</Link></li>
            </ul>
          </nav>
        </div>
        <p className="mx-auto max-w-[1200px] px-4 pb-8 text-caption text-steel sm:px-6">© {new Date().getFullYear()} Politeknik TEDC</p>
      </footer>
    </div>
  );
}
