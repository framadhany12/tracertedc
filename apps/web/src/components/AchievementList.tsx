import { formatDate } from '../lib/format';
import type { AchievementCategory, AlumniAchievement } from '../lib/types';
import { Badge } from './ui';

const ORDER: AchievementCategory[] = ['sertifikasi', 'pelatihan', 'seminar', 'organisasi'];
const TITLE: Record<AchievementCategory, string> = {
  sertifikasi: 'Sertifikasi',
  pelatihan: 'Pelatihan',
  seminar: 'Seminar',
  organisasi: 'Pengalaman organisasi',
};

/** Baris keterangan sesuai jenis: penerbit + masa berlaku, penyelenggara + tanggal, atau jabatan + periode. */
function details(c: AlumniAchievement) {
  const d = (v: string | null) => (v ? formatDate(v) : '');
  switch (c.category) {
    case 'sertifikasi':
      return [c.issuer, c.issuedAt && `terbit ${d(c.issuedAt)}`, c.expiresAt && `berlaku sampai ${d(c.expiresAt)}`];
    case 'organisasi':
      return [c.role, c.issuedAt && `${d(c.issuedAt)} – ${c.expiresAt ? d(c.expiresAt) : 'sekarang'}`];
    case 'seminar':
      return [c.issuer, c.issuedAt && d(c.issuedAt)];
    default:
      return [c.issuer, c.issuedAt && (c.expiresAt && c.expiresAt !== c.issuedAt ? `${d(c.issuedAt)} – ${d(c.expiresAt)}` : d(c.issuedAt))];
  }
}

/**
 * Riwayat sertifikasi, pelatihan, seminar, dan organisasi pelamar, dikelompokkan per jenis.
 * Jenis yang kosong tetap disebut, supaya perekrut tahu pelamar memang belum mengisinya.
 */
export function AchievementList({ items, headingLevel: H = 'h3' }: { items: AlumniAchievement[]; headingLevel?: 'h3' | 'h4' }) {
  const now = new Date();
  return (
    <div className="flex flex-col gap-5">
      {ORDER.map((cat) => {
        const rows = items.filter((c) => c.category === cat);
        return (
          <section key={cat} aria-label={TITLE[cat]}>
            <H className="eyebrow">{TITLE[cat]}{rows.length > 0 && <span className="ml-1 tabular-nums">({rows.length})</span>}</H>
            {rows.length ? (
              <ul className="mt-2 flex flex-col gap-3">
                {rows.map((c) => {
                  const expired = c.category === 'sertifikasi' && c.expiresAt && new Date(c.expiresAt) < now;
                  const info = details(c).filter(Boolean).join(' · ');
                  return (
                    <li key={c.id} className="text-body-sm">
                      <p className="font-medium text-ink">
                        {c.name} {expired && <Badge tone="warn">Kedaluwarsa</Badge>}
                      </p>
                      {info && <p className="text-steel">{info}</p>}
                      {c.credentialUrl && (
                        <a href={c.credentialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand-strong underline underline-offset-4 lg:min-h-8">
                          Lihat bukti<span className="sr-only"> {c.name} (membuka tab baru)</span>
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-body-sm text-steel">Belum diisi.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
