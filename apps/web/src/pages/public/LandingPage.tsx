import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SeminarCard } from '../../components/seminar/SeminarCard';
import { OpportunityStats } from '../../components/stats/OpportunityStats';
import { CountStat, percentText, ProgressBar } from '../../components/stats/StatParts';
import { ButtonLink, cx } from '../../components/ui';
import { get } from '../../lib/api';
import { homePathFor, useAuth } from '../../lib/auth';
import { useReveal } from '../../lib/motion';
import type { PublicSeminar } from '../../lib/types';
import { LoginForm } from '../auth/LoginPage';
import { PublicLayout } from './PublicLayout';
import { publicStatsQuery } from './PublicStatsPage';

export function LandingPage() {
  const { user } = useAuth();
  const card = useReveal<HTMLDivElement>();

  return (
    <PublicLayout>
      <section id="beranda" className="hero-sky">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.1fr_440px] lg:items-center lg:gap-16 lg:pb-24 lg:pt-20">
          <div>
            <p className="text-body-sm font-medium text-brand-deep">Tracer Study Politeknik TEDC</p>
            <h1 className="mt-4 text-[34px] font-semibold leading-[1.1] tracking-[-1px] text-ink sm:text-[44px] lg:text-[56px] lg:tracking-[-1.5px]">
              Lulusan TEDC bekerja di mana, dan seberapa cepat?
            </h1>
            <p className="mt-5 max-w-[540px] text-subtitle text-charcoal">
              Alumni mengisi kuesioner sekali. Kampus mendapat data resmi untuk Kemdiktisaintek dan evaluasi kurikulum, dan alumni langsung bisa melamar ke perusahaan mitra yang sudah diverifikasi.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a href="#alur" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-control bg-canvas px-5 text-body-sm font-medium text-ink active:bg-surface lg:min-h-10">Lihat cara kerjanya</a>
              <ButtonLink to="/daftar-perusahaan" variant="ghost">Mewakili perusahaan?</ButtonLink>
            </div>
          </div>

          <div ref={card.ref} className={cx('reveal rounded-xl border border-hairline bg-panel p-6 shadow-mockup sm:p-8', card.visible && 'is-visible')}>
            {user ? (
              <>
                <h2 className="text-h4">Halo, {user.name}</h2>
                <p className="mt-2 text-body-md text-steel">Anda sudah masuk.</p>
                <ButtonLink to={homePathFor(user)} className="mt-6 w-full">Buka Dashboard</ButtonLink>
              </>
            ) : (
              <LoginForm compact />
            )}
          </div>
        </div>
      </section>

      <StatsStrip />

      <OpportunitiesStrip />

      <SeminarStrip />

      <HowItWorks />

      <section className="border-t border-hairline-soft bg-brand-soft">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-[620px]">
            <h2 className="text-h4 sm:text-h3">Mencari lulusan untuk tim Anda?</h2>
            <p className="mt-2 text-body-md text-charcoal">
              Perusahaan yang lolos verifikasi admin kampus bisa memasang lowongan, menyaring pelamar per tahap, dan mengundang alumni yang membuka profilnya.
            </p>
          </div>
          <ButtonLink to="/daftar-perusahaan">Daftarkan perusahaan</ButtonLink>
        </div>
      </section>
    </PublicLayout>
  );
}

/** Pintu masuk ke halaman publik Loker & Rekrutmen dan Seminar. */
function OpportunitiesStrip() {
  const { ref, visible } = useReveal<HTMLElement>();
  const items = [
    {
      to: '/loker',
      eyebrow: 'Loker & Rekrutmen',
      title: 'Lowongan dari perusahaan mitra terverifikasi',
      body: 'Lihat perusahaan, bidang usahanya, dan lulusan prodi yang dicari. Alumni masuk ke akun untuk melamar.',
      cta: 'Lihat lowongan',
    },
    {
      to: '/seminar',
      eyebrow: 'Seminar',
      title: 'Seminar dan kelas karier untuk umum',
      body: 'Terbuka untuk alumni, mahasiswa, perusahaan, dan masyarakat. Daftar cukup dengan nama dan email.',
      cta: 'Lihat jadwal seminar',
    },
  ];
  return (
    <section ref={ref} aria-label="Loker dan seminar" className={cx('reveal mx-auto max-w-[1200px] px-4 pt-16 sm:px-6 lg:pt-24', visible && 'is-visible')}>
      <div className="grid gap-6 md:grid-cols-2">
        {items.map((it) => (
          <div key={it.to} className="flex flex-col rounded-xl border border-hairline bg-panel p-6 sm:p-8">
            <p className="text-body-sm font-medium text-brand-deep">{it.eyebrow}</p>
            <h2 className="mt-2 text-h4">{it.title}</h2>
            <p className="mt-2 text-body-md text-charcoal">{it.body}</p>
            <div className="mt-6">
              <ButtonLink to={it.to} variant="secondary">{it.cta}</ButtonLink>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Seminar terdekat plus riwayat seminar yang sudah terlaksana, sebagai rekam jejak kegiatan kampus. */
function SeminarStrip() {
  const q = useQuery({ queryKey: ['public-seminars'], queryFn: () => get<PublicSeminar[]>('/public/seminars') });
  const { ref, visible } = useReveal<HTMLElement>();
  const all = q.data ?? [];
  // Satu baris penuh (5 kartu) per kelompok di layar lebar.
  const upcoming = all.filter((s) => s.phase !== 'completed').slice(0, 5);
  const past = all.filter((s) => s.phase === 'completed').slice(0, 5);
  if (q.isError || (q.data && !upcoming.length && !past.length)) return null;
  return (
    <section id="seminar" ref={ref} aria-labelledby="seminar-title" className={cx('reveal mx-auto max-w-[1200px] scroll-mt-20 px-4 pt-16 sm:px-6 lg:pt-24', visible && 'is-visible')}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 id="seminar-title" className="text-h3 sm:text-h2">Seminar</h2>
        <Link to="/seminar" className="inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4">
          Lihat semua seminar
        </Link>
      </div>
      {!q.data ? (
        <p className="mt-6 text-body-sm text-steel">Memuat seminar…</p>
      ) : (
        <>
          {upcoming.length > 0 && (
            <>
              <h3 className="mt-8 text-h5">Akan datang</h3>
              <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {upcoming.map((s) => (
                  <li key={s.id}>
                    <SeminarCard compact seminar={s} headingLevel="h4" action={s.registrationOpen ? <ButtonLink to="/seminar" className="w-full">Daftar</ButtonLink> : undefined} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {past.length > 0 && (
            <>
              <h3 className="mt-10 text-h5">Telah dilaksanakan</h3>
              <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                {past.map((s) => (
                  <li key={s.id}>
                    <SeminarCard compact seminar={s} headingLevel="h4" />
                  </li>
                ))}
              </ul>
              <Link to="/seminar#riwayat" className="mt-4 inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4">
                Lihat riwayat seminar lainnya
              </Link>
            </>
          )}
        </>
      )}
    </section>
  );
}

function HowItWorks() {
  const { ref, visible } = useReveal<HTMLElement>();
  return (
    <section id="alur" ref={ref} aria-labelledby="alur-title" className={cx('reveal mx-auto max-w-[1200px] scroll-mt-20 px-4 py-16 sm:px-6 lg:py-24', visible && 'is-visible')}>
      <h2 id="alur-title" className="max-w-[640px] text-h3 sm:text-h2">Satu kuesioner, tiga pihak terbantu</h2>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <h3 className="text-h5">Alumni</h3>
          <ol className="mt-4 flex flex-col gap-4 border-l-2 border-brand pl-5 text-body-md text-charcoal">
            <li>
              <span className="font-medium text-ink">Aktifkan akun dari tautan kampus.</span> Akun dibuat dari data kelulusan, dikirim lewat email atau WhatsApp. Tidak perlu mendaftar.
            </li>
            <li>
              <span className="font-medium text-ink">Isi kuesioner tracer study.</span> Tersimpan otomatis per jawaban, bisa dilanjutkan kapan saja selama periode dibuka.
            </li>
            <li>
              <span className="font-medium text-ink">Lamar lowongan mitra.</span> Job portal terbuka setelah kuesioner terkirim; perusahaan bisa mengundang bila Anda mengizinkan profil ditemukan.
            </li>
          </ol>
          <Link to="/lupa-sandi" className="mt-6 inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4">
            Belum menerima tautan aktivasi?
          </Link>
        </div>
        <div>
          <h3 className="text-h5">Perusahaan</h3>
          <p className="mt-4 text-body-md text-charcoal">
            Daftarkan perusahaan, lengkapi profil dan prodi yang dibutuhkan, lalu tunggu verifikasi admin kampus. Setelah disetujui, pasang lowongan, kelola pelamar per tahap, dan cari talenta berdasarkan prodi dan keahlian.
          </p>
        </div>
        <div>
          <h3 className="text-h5">Kampus</h3>
          <p className="mt-4 text-body-md text-charcoal">
            Pantau pengisian per prodi, kirim pengingat, hitung capaian IKU 1 dari data yang sama, dan ekspor ke format tracerstudy.kemdiktisaintek.go.id.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Ringkasan semua angkatan + lima prodi pertama; versi lengkap di /statistik. */
function StatsStrip() {
  const q = useQuery(publicStatsQuery('semua'));
  const { ref, visible } = useReveal<HTMLElement>();
  const d = q.data;
  if (q.isError || (d && !d.alumni)) return null;
  return (
    <section id="statistik" ref={ref} aria-labelledby="statistik-title" className={cx('reveal border-y border-hairline-soft bg-surface-soft', visible && 'is-visible')}>
      <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 lg:py-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="statistik-title" className="text-h3 sm:text-h2">Statistik semua angkatan</h2>
            <p className="mt-2 text-body-md text-charcoal">Diambil langsung dari data tracer study, diperbarui paling lambat 1 menit.</p>
          </div>
          <Link to="/statistik?tahun=semua" className="inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4">
            Lihat statistik per tahun
          </Link>
        </div>
        {!d ? (
          <p className="mt-8 text-body-sm text-steel">Memuat statistik…</p>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.2fr]">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-8 rounded-xl border border-hairline bg-panel p-6">
              <CountStat value={d.alumni} label="Alumni terdata" />
              <CountStat value={d.respondents} label="Sudah mengisi" tone="brand" hint={d.responseRate === null ? undefined : `${percentText(d.respondents, d.alumni)} dari alumni`} />
              <CountStat value={d.partnerCompanies} label="Perusahaan mitra" />
              <CountStat value={d.studyPrograms} label="Program studi" />
            </dl>
            <div className="rounded-xl border border-hairline bg-panel p-6">
              <h3 className="text-body-md font-semibold text-ink">Selesai mengisi per program studi</h3>
              <ul className="mt-5 flex flex-col gap-4">
                {d.progress.programs.slice(0, 5).map((p) => (
                  <li key={p.level + p.name} className="grid gap-2 sm:grid-cols-[200px_minmax(0,1fr)_56px] sm:items-center sm:gap-4">
                    <span className="text-body-sm text-ink">{p.level} {p.name}</span>
                    <ProgressBar selesai={p.selesai} sedang={p.sedang} belum={p.belum} label={`${p.level} ${p.name}`} />
                    <span className="text-body-sm tabular-nums text-charcoal sm:text-right">{percentText(p.selesai, p.total)}</span>
                  </li>
                ))}
              </ul>
              {d.progress.programs.length > 5 && <p className="mt-4 text-caption text-steel">{d.progress.programs.length - 5} prodi lain ada di halaman statistik.</p>}
            </div>
          </div>
        )}
        {d && <OpportunityStats className="mt-8" />}
      </div>
    </section>
  );
}
