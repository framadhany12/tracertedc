export type SearchGroup = 'Halaman' | 'Lowongan' | 'Alumni' | 'Perusahaan';

export interface SearchHit {
  key: string;
  group: SearchGroup;
  title: string;
  subtitle?: string;
  to: string;
}

export type SearchSource = 'jobs' | 'employerJobs' | 'alumni' | 'companies';

export const MIN_CHARS = 2;
export const MAX_PER_GROUP = 5;

export const normalizeNeedle = (raw: string): string => raw.trim().replace(/\s+/g, ' ').toLowerCase();

export const shouldSearch = (raw: string): boolean => normalizeNeedle(raw).length >= MIN_CHARS;

export function matchPages(pages: { to: string; label: string }[], raw: string): SearchHit[] {
  const needle = normalizeNeedle(raw);
  return pages
    .filter((p) => p.label.toLowerCase().includes(needle))
    .map((p) => ({ key: `page:${p.to}`, group: 'Halaman', title: p.label, to: p.to }));
}

interface SearchUser {
  role: 'alumni' | 'employer' | 'admin_tracer' | 'super_admin';
  tracerCompleted?: boolean | null;
  portalOpen?: boolean | null;
  companyStatus?: string | null;
  adminScope?: string | null;
  twoFactorSetupRequired?: boolean | null;
  mustChangePassword?: boolean | null;
}

/** Sumber data yang boleh dicari akun ini. Harus mengikuti aturan menu dan guard server, bukan lebih longgar. */
export function sourcesFor(u: SearchUser): SearchSource[] {
  if (u.twoFactorSetupRequired || u.mustChangePassword) return [];
  if (u.role === 'alumni') return u.portalOpen ? ['jobs'] : [];
  if (u.role === 'employer') return u.companyStatus === 'approved' ? ['employerJobs'] : [];
  // Data alumni hanya untuk admin universitas; admin jurusan/prodi tidak punya sumber pencarian data.
  return u.adminScope === 'universitas' ? ['alumni', 'companies'] : [];
}

export function capPerGroup(hits: SearchHit[], max: number = MAX_PER_GROUP): SearchHit[] {
  const seen = new Map<SearchGroup, number>();
  return hits.filter((h) => {
    const n = (seen.get(h.group) ?? 0) + 1;
    seen.set(h.group, n);
    return n <= max;
  });
}

export function filterByText<T>(rows: T[], raw: string, fields: (row: T) => (string | null | undefined)[]): T[] {
  const needle = normalizeNeedle(raw);
  return rows.filter((r) => fields(r).some((f) => f?.toLowerCase().includes(needle)));
}

/**
 * Daftar hasil sudah stabil: kata kunci tertunda sudah menyusul dan tidak ada sumber yang masih memuat.
 * Enter sebelum itu akan membuka hasil yang bergeser posisinya begitu data datang.
 */
export function isSettled(raw: string, debounced: string, statuses: readonly ('loading' | 'error' | 'ready')[]): boolean {
  if (!shouldSearch(raw) || statuses.length === 0) return true;
  return normalizeNeedle(raw) === normalizeNeedle(debounced) && !statuses.includes('loading');
}

export function searchUrl(source: 'jobs' | 'alumni', raw: string): string {
  const path = source === 'jobs' ? '/alumni/jobs' : '/admin/alumni';
  return `${path}?q=${encodeURIComponent(raw.trim())}`;
}
