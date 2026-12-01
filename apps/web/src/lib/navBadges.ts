/**
 * Badge angka per menu sidebar.
 *
 * Dua sumber, dengan aturan hilang yang berbeda:
 * - `pending`: hal yang menunggu tindakan (undangan belum dijawab, pelamar belum ditinjau, antrean verifikasi, …).
 *   Dihitung dari data, jadi baru hilang setelah dieksekusi — membuka menunya saja tidak cukup.
 * - `unreadByUrl`: notifikasi informasi yang belum dibaca, dipetakan ke menu lewat tautannya.
 *   Hilang setelah menu itu dibuka (dilihat), karena tidak butuh konfirmasi.
 * Bila keduanya ada, yang dipakai angka terbesar: satu kejadian (mis. undangan baru) sering punya notifikasi
 * sekaligus item pending, jadi bila dijumlah akan terhitung dua kali. Setelah menu dibuka tinggal angka pending.
 */
export interface NavCounts {
  unreadByUrl: Record<string, number>;
  pending: Record<string, number>;
}

const bare = (url: string) => url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';

/** Menu tujuan untuk sebuah tautan: path menu terpanjang yang sama dengan tautan atau menjadi induknya. */
export function menuForUrl(url: string, menuPaths: readonly string[]): string | null {
  const path = bare(url);
  let best: string | null = null;
  for (const m of menuPaths) {
    if ((path === m || path.startsWith(`${m}/`)) && (!best || m.length > best.length)) best = m;
  }
  return best;
}

/** Jumlah notifikasi belum dibaca per menu. */
export function unreadPerMenu(unreadByUrl: Record<string, number>, menuPaths: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [url, n] of Object.entries(unreadByUrl)) {
    const m = menuForUrl(url, menuPaths);
    if (m) out[m] = (out[m] ?? 0) + n;
  }
  return out;
}

/** Angka badge final per menu. `pendingExtra` = tindakan yang diketahui klien (mis. kuesioner tracer belum dikirim). */
export function badgeCounts(counts: NavCounts | undefined, menuPaths: readonly string[], pendingExtra: Record<string, number> = {}): Record<string, number> {
  const unread = unreadPerMenu(counts?.unreadByUrl ?? {}, menuPaths);
  const out: Record<string, number> = {};
  for (const m of menuPaths) {
    const pending = (counts?.pending[m] ?? 0) + (pendingExtra[m] ?? 0);
    const n = Math.max(pending, unread[m] ?? 0);
    if (n > 0) out[m] = n;
  }
  return out;
}
