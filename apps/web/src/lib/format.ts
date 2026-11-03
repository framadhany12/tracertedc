const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const rupiahFmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });

export const formatDate = (v: string | Date | null | undefined) => (v ? dateFmt.format(new Date(v)) : '');
export const formatDateTime = (v: string | Date | null | undefined) => (v ? dateTimeFmt.format(new Date(v)) : '');
export const formatTime = (v: string | Date | null | undefined) => (v ? timeFmt.format(new Date(v)) : '');
export const rupiah = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === '' ? '' : rupiahFmt.format(Number(v));

export function salaryLabel(min: string | null, max: string | null) {
  if (!min && !max) return 'Gaji tidak dicantumkan';
  if (min && max) return `${rupiah(min)} – ${rupiah(max)}`;
  return min ? `Mulai ${rupiah(min)}` : `Hingga ${rupiah(max)}`;
}

export const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

/** Nilai untuk <input type="date">. */
export const isoDate = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : '');

/** Sama dengan normalizePhone di API: 08xx/8xx/62xx → 62xxxxxxxxxx. */
export function normalizePhone(raw: string) {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('0')) d = `62${d.slice(1)}`;
  else if (d.startsWith('8')) d = `62${d}`;
  return d;
}
