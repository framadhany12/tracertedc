import { waNumber, whatsappLink } from '../lib/whatsapp';
import { IconAnchor, IconButton } from './IconButton';

/**
 * Tombol ikon chat WhatsApp (wa.me) di baris tabel. Membuka WhatsApp milik pengguna sendiri dengan pesan
 * pembuka yang bisa diubah; aplikasi tidak mengirim apa pun. Nomor kosong/tidak valid → tombol nonaktif
 * dengan alasan di tooltip (`unavailableLabel` untuk alasan khusus, mis. kontak belum terbuka).
 */
export function WhatsappAction({ name, phone, message, unavailableLabel }: { name: string; phone: string | null | undefined; message: string; unavailableLabel?: string }) {
  if (waNumber(phone)) return <IconAnchor href={whatsappLink(phone!, message)} icon="chat" tone="primary" label={`Hubungi ${name} via WhatsApp`} />;
  return <IconButton icon="chat" label={unavailableLabel ?? (phone ? 'Nomor HP alumni tidak valid untuk WhatsApp' : 'Alumni belum mengisi nomor HP')} disabled />;
}
