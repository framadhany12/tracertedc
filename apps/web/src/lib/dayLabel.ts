const longDate = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Contoh: "Sabtu, 21 November 2026". */
export const todayLabel = (now: Date): string => longDate.format(now);

export type Greeting = 'Selamat pagi' | 'Selamat siang' | 'Selamat sore' | 'Selamat malam';

export function greetingFor(now: Date): Greeting {
  const h = now.getHours();
  if (h >= 4 && h <= 10) return 'Selamat pagi';
  if (h >= 11 && h <= 14) return 'Selamat siang';
  if (h >= 15 && h <= 17) return 'Selamat sore';
  return 'Selamat malam';
}
