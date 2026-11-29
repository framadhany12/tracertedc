import { CampusContacts } from '../components/CampusContacts';
import { PageHeader } from '../components/ui';

/** Kontak person kampus untuk alumni dan perusahaan. */
export function ContactsPage() {
  return (
    <div className="max-w-[880px]">
      <PageHeader eyebrow="Kampus" title="Kontak kampus">
        Hubungi petugas berikut untuk pertanyaan tracer study, akun, lowongan, atau kerja sama.
      </PageHeader>
      <CampusContacts />
    </div>
  );
}
