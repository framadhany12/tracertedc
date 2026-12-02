import { useCampusContacts, whatsappLink } from '../lib/siteInfo';
import type { ContactPerson } from '../lib/types';
import { Icon } from './icons';
import { ButtonLink, Card, cx, EmptyState, ErrorState, Loading } from './ui';

function ContactItem({ c }: { c: ContactPerson }) {
  return (
    <li className="flex flex-col gap-1">
      <p className="text-body-md font-medium text-ink">{c.name}</p>
      {c.position && <p className="text-caption text-steel">{c.position}</p>}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
        {c.phone && (
          <>
            <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center gap-1.5 text-brand-strong underline underline-offset-4 lg:min-h-9">
              <Icon name="phone" className="h-4 w-4" />
              {c.phone}
            </a>
            <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand-strong underline underline-offset-4 lg:min-h-9">
              WhatsApp<span className="sr-only"> {c.name} (membuka tab baru)</span>
            </a>
          </>
        )}
        {c.email && (
          <a href={`mailto:${c.email}`} className="inline-flex min-h-11 items-center break-all text-brand-strong underline underline-offset-4 lg:min-h-9">
            {c.email}
          </a>
        )}
      </div>
    </li>
  );
}

/**
 * Kontak person kampus dari menu Sistem → Kontak & akreditasi. Server sudah menyaring sesuai peran.
 * `compact` menampilkan maksimal dua kontak dengan tautan ke halaman lengkap.
 */
export function CampusContacts({ compact = false, className }: { compact?: boolean; className?: string }) {
  const q = useCampusContacts();
  const contacts = q.data ?? [];
  if (compact && (q.isPending || q.isError || !contacts.length)) return null;
  if (q.isPending) return <Loading what="kontak kampus" />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!contacts.length) {
    return (
      <EmptyState title="Belum ada kontak kampus">
        Admin kampus belum mencantumkan petugas yang bisa dihubungi. Kontak muncul di sini setelah ditambahkan admin.
      </EmptyState>
    );
  }
  const shown = compact ? contacts.slice(0, 2) : contacts;

  if (!compact) {
    return (
      <ul className={cx('grid gap-4 sm:grid-cols-2', className)}>
        {shown.map((c, i) => (
          <li key={i} className="list-none">
            <Card><ul><ContactItem c={c} /></ul></Card>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Card className={className}>
      <h2 className="text-h5">Kontak kampus</h2>
      <p className="mt-1 text-body-sm text-steel">Ada kendala atau pertanyaan? Hubungi:</p>
      <ul className="mt-4 flex flex-col gap-4">
        {shown.map((c, i) => <ContactItem key={i} c={c} />)}
      </ul>
      {contacts.length > shown.length && (
        <ButtonLink to="/kontak" variant="ghost" className="mt-3">Lihat semua kontak ({contacts.length})</ButtonLink>
      )}
    </Card>
  );
}
