import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import type { Accreditation, ContactPerson } from './types';

/** Tautan akreditasi (publik). Disimpan lama di cache karena jarang berubah. */
export const useAccreditation = () =>
  useQuery({
    queryKey: ['site-public'],
    queryFn: () => get<{ accreditation: Accreditation | null }>('/public/site'),
    staleTime: 10 * 60_000,
    select: (d) => d.accreditation,
  });

/** Kontak kampus yang relevan untuk peran pengguna yang sedang masuk. */
export const useCampusContacts = (enabled = true) =>
  useQuery({ queryKey: ['site-contacts'], queryFn: () => get<ContactPerson[]>('/site/contacts'), staleTime: 10 * 60_000, enabled });

/** Nomor 08xx / 62xx → tautan wa.me. */
export function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}
