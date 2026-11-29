import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { KeyboardEvent, ReactNode, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PartnerInfoNotice } from '../../components/PartnerInfoNotice';
import { BarList, ChartCard, DonutChart, TrendChart } from '../../components/stats/Charts';
import { ProgressSection, YearSelect, yearText } from '../../components/stats/ProgressSection';
import { CountStat } from '../../components/stats/StatParts';
import { cx, ErrorState, Loading, PageHeader, pillClass } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { greetingFor, todayLabel } from '../../lib/dayLabel';
import { activityLabel, applicationStatusLabel } from '../../lib/labels';
import type { StatsDashboard } from '../../lib/types';

const waitingLabel: Record<string, string> = { lt3: '< 3 bulan', '3to5': '3–5 bulan', '6to11': '6–11 bulan', gte12: '≥ 12 bulan' };
const relevanceLabel: Record<string, string> = { tinggi: 'Erat', sedang: 'Cukup erat', rendah: 'Kurang erat' };
const fmtRate = (v: number | null) => (v === null ? '—' : `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(v)}%`);

type Tab = 'ringkasan' | 'mitra' | 'prodi';
const TABS: { id: Tab; label: string }[] = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'mitra', label: 'Perusahaan & rekrutmen' },
  { id: 'prodi', label: 'Per program studi' },
];

/** Tab ARIA: panah kiri/kanan berpindah tab, isi tab lain tidak dirender. */
function Tabs({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = (i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    onChange(TABS[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label="Bagian Dashboard" className="inline-flex max-w-full overflow-x-auto rounded-full border border-hairline bg-panel p-1">
      {TABS.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => (refs.current[i] = el)}
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
          className={cx('min-h-11 whitespace-nowrap px-4 text-body-sm font-medium transition-colors lg:min-h-9', pillClass(value === t.id))}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Panel({ id, children }: { id: Tab; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="mt-6">
      {children}
    </div>
  );
}

export function StatisticsPage() {
  const { user } = useAuth();
  const now = new Date();
  const [params, setParams] = useSearchParams();
  const tahun = params.get('tahun') ?? 'semua';
  const tab = (TABS.some((t) => t.id === params.get('bagian')) ? params.get('bagian') : 'ringkasan') as Tab;
  const setParam = (key: string, value: string, fallback: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (value === fallback) n.delete(key);
      else n.set(key, value);
      return n;
    });
  const q = useQuery({
    queryKey: ['stats-dashboard', tahun],
    queryFn: () => get<StatsDashboard>(`/admin/stats/dashboard?tahun=${encodeURIComponent(tahun)}`),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const limited = d?.scope === 'terbatas';

  return (
    <>
      <PageHeader
        eyebrow={todayLabel(now)}
        title={`${greetingFor(now)}, ${user?.name ?? ''}`.replace(/,\s*$/, '')}
        actions={d && <YearSelect years={d.years} value={d.year} onChange={(v) => setParam('tahun', v, 'semua')} />}
      >
        {limited
          ? `Statistik tracer study, hanya program studi dalam cakupan akun Anda, ${yearText(d?.year ?? null)}.`
          : `Statistik tracer study seluruh alumni Politeknik TEDC, ${yearText(d?.year ?? null)}. Angka diperbarui paling lambat 1 menit.`}
      </PageHeader>
      <PartnerInfoNotice className="mb-6" />

      {q.isPending ? (
        <Loading what="statistik" />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : d && (
        <div className={cx('transition-opacity', q.isFetching && 'opacity-70')}>
          <section aria-labelledby="ringkasan-angka">
            <h2 id="ringkasan-angka" className="sr-only">Angka utama</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <CountStat variant="tile" value={d.totals.alumni} label="Alumni terdata" hint={`${d.totals.studyPrograms} program studi`} />
              <CountStat variant="focus" value={d.totals.respondents} label="Sudah mengisi" hint={d.totals.responseRate === null ? undefined : `${fmtRate(d.totals.responseRate)} dari alumni`} />
              <CountStat variant="tile" value={d.outcomes.workingRate} suffix="%" label="Bekerja atau wiraswasta" hint="Dari kegiatan yang diketahui" />
              <CountStat variant="tile" value={d.outcomes.ikuRate} suffix="%" label="Capaian IKU 1" hint="Dari responden" />
              <CountStat variant="tile" value={d.outcomes.avgWaitingMonths} suffix=" bln" label="Rata masa tunggu" hint="Kerja pertama" />
              <CountStat variant="tile" value={d.outcomes.salaryAboveThresholdRate} suffix="%" label="Gaji di atas ambang" hint="Pengali × UMP" />
            </div>
          </section>

          <div className="mt-8">
            <Tabs value={tab} onChange={(t) => setParam('bagian', t, 'ringkasan')} />
          </div>

          {tab === 'ringkasan' && (
            <Panel id="ringkasan">
              <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
                <ChartCard title="Berapa persen lulusan tiap angkatan yang sudah mengisi?" hint="Tidak terpengaruh filter tahun. Arahkan kursor ke grafik untuk rincian per angkatan.">
                  <TrendChart data={d.trend} />
                </ChartCard>
                <ChartCard title="Apa kegiatan responden saat ini?" hint={`Dari ${d.totals.respondents} responden.`}>
                  {d.totals.respondents ? (
                    <DonutChart title="Kegiatan responden" centerLabel="responden" items={d.outcomes.activity.map((a) => ({ key: a.key, label: activityLabel[a.key] ?? a.key, value: a.count }))} />
                  ) : (
                    <p className="text-body-sm text-steel">Belum ada alumni yang menyelesaikan kuesioner. Grafik muncul setelah respons pertama dikirim.</p>
                  )}
                </ChartCard>
                <ChartCard title="Berapa lama sampai kerja pertama?" hint="Responden yang bekerja atau berwiraswasta dengan tanggal mulai diketahui.">
                  <BarList items={d.outcomes.waiting.map((w) => ({ key: w.key, label: waitingLabel[w.key], value: w.count }))} emptyText="Belum ada data masa tunggu." />
                </ChartCard>
                <ChartCard title="Seberapa erat pekerjaan dengan prodi?" hint="Penilaian alumni sendiri di kuesioner (F14).">
                  <BarList tone="text-brand-deep" items={d.outcomes.relevance.map((r) => ({ key: r.key, label: relevanceLabel[r.key], value: r.count }))} emptyText="Belum ada jawaban keselarasan." />
                </ChartCard>
                <ChartCard title="Berapa pendapatan responden per bulan?" hint="Dikelompokkan ke rentang gaji di master data." className="lg:col-span-2">
                  <BarList tone="text-tag" items={d.outcomes.salary.map((s, i) => ({ key: String(i), label: s.label, value: s.count }))} emptyText="Belum ada responden yang mengisi gaji." />
                </ChartCard>
              </div>
            </Panel>
          )}

          {tab === 'mitra' && (
            <Panel id="mitra">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {d.companies.registered && (
                  <>
                    <CountStat variant="tile" value={d.companies.registered.approved} label="Perusahaan terverifikasi" tone="brand" />
                    <CountStat variant="tile" value={d.companies.registered.pending} label="Menunggu verifikasi" hint={d.companies.registered.rejected ? `${d.companies.registered.rejected} ditolak` : undefined} />
                  </>
                )}
                <CountStat variant="tile" value={d.companies.openJobs} label={limited ? 'Lowongan aktif untuk prodi Anda' : 'Lowongan aktif'} hint={`Dari ${d.companies.withOpenJobs} perusahaan`} />
                <CountStat variant="tile" value={d.companies.withApplicants} label="Perusahaan dilamar alumni" />
                <CountStat variant="tile" value={d.companies.hiring} label="Perusahaan merekrut alumni" />
                <CountStat variant="tile" value={d.applications.total} label="Lamaran alumni" hint={`${d.applications.byStatus.find((s) => s.key === 'hired')?.count ?? 0} diterima`} />
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <ChartCard title="Sampai tahap mana lamaran alumni?" hint="Status terakhir tiap lamaran di job portal.">
                  <BarList items={d.applications.byStatus.map((s) => ({ key: s.key, label: applicationStatusLabel[s.key as keyof typeof applicationStatusLabel], value: s.count }))} emptyText="Belum ada lamaran." />
                </ChartCard>
                {d.companies.topIndustries ? (
                  <ChartCard
                    title="Bidang apa saja perusahaan mitra?"
                    hint="Lima bidang terbanyak dari perusahaan terverifikasi."
                    action={<Link to="/admin/perusahaan" className="inline-flex min-h-11 items-center whitespace-nowrap text-body-sm font-medium text-brand-strong underline-offset-4 hover:underline lg:min-h-8">Kelola</Link>}
                  >
                    <BarList tone="text-brand-deep" items={d.companies.topIndustries.map((x) => ({ key: x.industry, label: x.industry, value: x.count }))} emptyText="Belum ada perusahaan terverifikasi." />
                  </ChartCard>
                ) : (
                  <ChartCard title="Tentang angka perusahaan">
                    <p className="text-body-sm text-charcoal">
                      Perusahaan tidak terikat pada jurusan, jadi jumlah pendaftar dan verifikasi hanya tampil untuk admin universitas. Angka di atas hanya menghitung lowongan yang menyasar jurusan Anda dan lamaran dari alumninya.
                    </p>
                  </ChartCard>
                )}
              </div>
            </Panel>
          )}

          {tab === 'prodi' && (
            <Panel id="prodi">
              <ChartCard title="Capaian per program studi" hint={`${yearText(d.year)}. IKU 1 dihitung dari responden; masa tunggu dari responden yang bekerja.`}>
                <div className="relative overflow-x-auto">
                  <table className="data-table min-w-[760px]">
                    <caption className="sr-only">Capaian per program studi, {yearText(d.year)}</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="font-medium">Program studi</th>
                        <th scope="col" className="text-right font-medium">Alumni</th>
                        <th scope="col" className="text-right font-medium">Responden</th>
                        <th scope="col" className="text-right font-medium">Tingkat respons</th>
                        <th scope="col" className="text-right font-medium">Bekerja/wiraswasta</th>
                        <th scope="col" className="text-right font-medium">IKU 1</th>
                        <th scope="col" className="text-right font-medium">Masa tunggu</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.programs.length === 0 ? (
                        <tr><td colSpan={7} className="text-steel">Belum ada data alumni untuk {yearText(d.year)}.</td></tr>
                      ) : d.programs.map((p) => (
                        <tr key={p.level + p.name} className="transition-colors hover:bg-surface-soft">
                          <th scope="row" className="font-normal text-ink">{p.level} {p.name}</th>
                          <td className="text-right tabular-nums">{p.alumni}</td>
                          <td className="text-right tabular-nums">{p.respondents}</td>
                          <td className="text-right tabular-nums">{fmtRate(p.responseRate)}</td>
                          <td className="text-right tabular-nums">{fmtRate(p.workingRate)}</td>
                          <td className="text-right tabular-nums">{fmtRate(p.ikuRate)}</td>
                          <td className="text-right tabular-nums">{p.avgWaitingMonths === null ? '—' : `${p.avgWaitingMonths} bln`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ChartCard>
              <h2 className="mt-10 text-h5">Progres pengisian <span className="text-brand-strong">{yearText(d.year)}</span></h2>
              <p className="mt-1 text-body-sm text-steel">Status terbaik tiap alumni di semua periode tracer. Arahkan kursor ke batang untuk rinciannya.</p>
              <ProgressSection progress={d.progress} />
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
