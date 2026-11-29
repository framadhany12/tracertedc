import { ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Brand } from '../../components/Brand';
import { InstallAppButton } from '../../components/InstallAppButton';
import { ThemeToggle } from '../../components/ThemeToggle';
import { ButtonLink, cx } from '../../components/ui';
import { homePathFor, useAuth } from '../../lib/auth';
import { useAccreditation } from '../../lib/siteInfo';

const links = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/loker', label: 'Loker & Rekrutmen' },
  { to: '/seminar', label: 'Seminar' },
  { to: '/statistik', label: 'Statistik' },
  { to: '/daftar-perusahaan', label: 'Regis Perusahaan' },
];

export function PublicLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);

  const accreditation = useAccreditation().data;
  // Tautan akreditasi diatur super admin; dibuka di tab baru karena mengarah ke situs luar.
  const accreditationLink = (className: string) =>
    accreditation ? (
      <a href={accreditation.url} target="_blank" rel="noopener noreferrer" className={className}>
        {accreditation.label}
        <span className="sr-only"> (membuka tab baru)</span>
      </a>
    ) : null;

  const cta = user ? <ButtonLink to={homePathFor(user)}>Buka Dashboard</ButtonLink> : <ButtonLink to="/masuk">Masuk</ButtonLink>;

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
          <nav aria-label="Navigasi publik" className="hidden items-center gap-1 xl:flex">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) => cx('flex min-h-11 items-center whitespace-nowrap rounded-md px-3 text-body-sm lg:min-h-10', isActive ? 'font-medium text-ink' : 'text-steel hover:text-ink')}
              >
                {l.label}
              </NavLink>
            ))}
            {accreditationLink('flex min-h-11 items-center whitespace-nowrap rounded-md px-3 text-body-sm text-steel hover:text-ink lg:min-h-10')}
          </nav>
          <div className="hidden items-center gap-3 xl:flex">
            <InstallAppButton />
            <ThemeToggle />
            {cta}
          </div>
          <button
            type="button"
            className="flex min-h-11 items-center rounded-md px-3 text-body-sm font-medium text-ink hover:bg-surface xl:hidden"
            aria-expanded={open}
            aria-controls="public-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Tutup' : 'Menu'}
          </button>
        </div>
        {open && (
          <nav id="public-menu" aria-label="Navigasi publik" className="border-t border-hairline-soft px-4 pb-4 xl:hidden">
            <ul className="flex flex-col">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end} className={({ isActive }) => cx('flex min-h-11 items-center text-body-md', isActive ? 'font-medium text-ink' : 'text-steel')}>
                    {l.label}
                  </NavLink>
                </li>
              ))}
              {accreditation && <li>{accreditationLink('flex min-h-11 items-center text-body-md text-steel')}</li>}
              <li><InstallAppButton variant="menu" /></li>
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
              <li><Link to="/loker" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Loker & Rekrutmen</Link></li>
              <li><Link to="/seminar" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Seminar</Link></li>
              <li><Link to="/statistik" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Statistik</Link></li>
              {accreditation && <li>{accreditationLink('inline-flex min-h-11 items-center text-steel hover:text-ink')}</li>}
              <li><Link to="/masuk" className="inline-flex min-h-11 items-center text-steel hover:text-ink">Masuk</Link></li>
              <li><InstallAppButton variant="footer" /></li>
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
