import type { MeResponse } from '@tracer/shared';
import type { IconName } from './icons';

export interface NavItem {
  to: string;
  /** Tautan ke situs luar (dibuka di tab baru), mis. halaman akreditasi. */
  href?: string;
  label: string;
  icon: IconName;
  locked?: boolean;
  badge?: 'notifications' | 'messages';
}

export type NavGroup = { title: string; items: NavItem[] };

export function navFor(user: MeResponse, site: { accreditationUrl?: string | null } = {}): NavGroup[] {
  const account: NavGroup = { title: 'Akun', items: [{ to: '/notifikasi', label: 'Notifikasi', icon: 'bell', badge: 'notifications' }] };
  if (user.twoFactorSetupRequired || user.mustChangePassword) return [{ title: 'Akun', items: [{ to: '/keamanan', label: 'Keamanan akun', icon: 'lock' }] }];

  if (user.role === 'alumni') {
    // Terkunci sampai profil lengkap DAN kuesioner tracer terkirim (ditegakkan juga di API).
    const locked = !user.portalOpen;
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
          { to: '/seminar-alumni', label: 'Seminar', icon: 'calendar', locked },
          { to: '/pesan', label: 'Pesan', icon: 'chat', badge: 'messages' },
          { to: '/karier', label: 'Riwayat karier', icon: 'timeline' },
          { to: '/profil', label: 'Profil & dokumen', icon: 'user' },
        ],
      },
      {
        title: 'Kampus',
        items: [
          { to: '/kontak', label: 'Kontak kampus', icon: 'phone' },
          ...(site.accreditationUrl ? [{ to: 'akreditasi', href: site.accreditationUrl, label: 'Akreditasi', icon: 'award' as const }] : []),
        ],
      },
      { ...account, items: [...account.items, { to: '/privasi', label: 'Privasi data', icon: 'shield' }] },
    ];
  }
  if (user.role === 'employer') {
    const locked = user.companyStatus !== 'approved';
    return [
      {
        title: 'Perusahaan',
        items: [
          { to: '/perusahaan', label: 'Profil & verifikasi', icon: 'building' },
          { to: '/perusahaan/kerja-sama', label: 'Pengajuan kerja sama', icon: 'handshake', locked },
          { to: '/perusahaan/seminar', label: 'Seminar', icon: 'calendar', locked },
          { to: '/kontak', label: 'Kontak kampus', icon: 'phone' },
        ],
      },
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
        { to: '/admin/statistik', label: 'Dashboard statistik', icon: 'chart' },
        { to: '/admin/monitoring', label: 'Monitoring pengisian', icon: 'activity' },
        ...(univ
          ? [
              { to: '/admin/periode', label: 'Periode', icon: 'calendar' as const },
              { to: '/admin/kuesioner', label: 'Kuesioner', icon: 'list' as const },
            ]
          : []),
        { to: '/admin/ekspor', label: 'Ekspor data', icon: 'download' },
        { to: '/admin/laporan-akhir', label: 'Laporan akhir', icon: 'file' },
      ],
    },
    {
      title: 'Alumni',
      // Data/akun alumni dan impor dikelola admin universitas; admin jurusan/prodi cukup melihat karier alumninya.
      items: [
        ...(univ ? [{ to: '/admin/alumni', label: 'Data & akun alumni', icon: 'database' as const }] : []),
        { to: '/admin/karier-alumni', label: 'Karier alumni', icon: 'users' },
        ...(univ ? [{ to: '/admin/impor', label: 'Impor data', icon: 'upload' as const }] : []),
      ],
    },
    {
      // Untuk admin jurusan/prodi: info lowongan & seminar sesuai prodinya. Admin universitas mengelola keduanya di grup Mitra.
      title: 'Karier & kegiatan',
      items: [
        { to: '/admin/lowongan-prodi', label: 'Lowongan & rekrutmen', icon: 'briefcase' },
        ...(univ ? [] : [{ to: '/admin/info-seminar', label: 'Seminar', icon: 'calendar' as const }]),
      ],
    },
    ...(univ
      ? [
          {
            title: 'Akses',
            items: [{ to: '/admin/login-as', label: 'Login as jurusan', icon: 'key' as const }],
          },
          {
            title: 'Mitra',
            items: [
              { to: '/admin/perusahaan', label: 'Verifikasi perusahaan', icon: 'check' as const },
              { to: '/admin/lowongan', label: 'Verifikasi lowongan', icon: 'briefcase' as const },
              { to: '/admin/kerja-sama', label: 'Pengajuan kerja sama', icon: 'handshake' as const },
              { to: '/admin/seminar', label: 'Seminar', icon: 'calendar' as const },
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
        { to: '/super/jurusan', label: 'Jurusan & prodi', icon: 'building' },
        { to: '/super/loker', label: 'Loker & rekrutmen', icon: 'briefcase' },
        { to: '/super/master', label: 'Master data', icon: 'sliders' },
        { to: '/super/admin', label: 'Admin & cakupan', icon: 'key' },
        { to: '/super/pengaturan', label: 'Pengaturan & template', icon: 'settings' },
        { to: '/super/kontak', label: 'Kontak & akreditasi', icon: 'phone' },
        { to: '/super/pemetaan-ekspor', label: 'Pemetaan ekspor', icon: 'map' },
        { to: '/super/audit', label: 'Log audit', icon: 'scroll' },
      ],
    });
  }
  return [...groups, { ...account, items: [...account.items, { to: '/keamanan', label: 'Keamanan akun', icon: 'lock' }] }];
}

export const roleLabel: Record<MeResponse['role'], string> = {
  super_admin: 'Super Admin',
  admin_tracer: 'Admin Tracer',
  alumni: 'Alumni',
  employer: 'Perusahaan',
};
