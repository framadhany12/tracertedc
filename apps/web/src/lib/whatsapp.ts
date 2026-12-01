/**
 * Nomor HP Indonesia → format internasional untuk wa.me (tanpa "+").
 * "0812-3456-789", "+62 812…", "62812…", "812…" → "62812…". Null bila bukan nomor yang masuk akal.
 */
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  return /^\d{10,15}$/.test(digits) ? digits : null;
}

/**
 * Tautan chat WhatsApp langsung (wa.me), opsional dengan pesan pembuka yang bisa diubah sebelum dikirim.
 * Pesan dikirim dari WhatsApp milik admin sendiri; aplikasi tidak mengirim apa pun.
 */
export function whatsappLink(phone: string, text?: string): string {
  const number = waNumber(phone) ?? phone.replace(/\D/g, '');
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
