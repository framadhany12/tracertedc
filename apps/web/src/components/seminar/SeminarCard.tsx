import { ReactNode, useState } from 'react';
import { formatDate, formatDateTime, formatTime } from '../../lib/format';
import { seminarModeLabel } from '../../lib/labels';
import type { PublicSeminar } from '../../lib/types';
import { Badge, Button, Modal } from '../ui';

export function scheduleText(s: { startsAt: string; endsAt: string | null }) {
  const start = new Date(s.startsAt);
  if (!s.endsAt) return `${formatDate(start)}, ${formatTime(start)}`;
  const end = new Date(s.endsAt);
  return start.toDateString() === end.toDateString()
    ? `${formatDate(start)}, ${formatTime(start)}–${formatTime(end)}`
    : `${formatDateTime(start)} – ${formatDateTime(end)}`;
}

export const isHeld = (s: Pick<PublicSeminar, 'phase'>) => s.phase === 'completed';

interface Props {
  seminar: PublicSeminar;
  /** Dipanggil oleh tombol daftar bawaan. Abaikan bila `action` diisi. */
  onRegister?: () => void;
  /** Mengganti area tombol di bawah kartu (mis. status pendaftaran alumni). */
  action?: ReactNode;
  headingLevel?: 'h2' | 'h3' | 'h4';
  /** Versi ringkas untuk grid rapat (5 per baris di beranda): tanpa deskripsi dan pembicara. */
  compact?: boolean;
}

/** Kartu seminar untuk halaman publik, beranda, dan laman alumni. Seminar terlaksana tampil sebagai riwayat. */
export function SeminarCard(props: Props) {
  return props.compact ? <CompactSeminarCard {...props} /> : <FullSeminarCard {...props} />;
}

function placeText(s: PublicSeminar, held: boolean) {
  return s.mode === 'online' ? (held ? 'Daring' : 'Daring (tautan setelah mendaftar)') : s.location ?? 'Diumumkan kemudian';
}

/** Kartu kecil (~220 px): flyer di atas, ringkasan satu-dua baris. Detail lengkap ada di halaman /seminar. */
function CompactSeminarCard({ seminar: s, onRegister, action, headingLevel: H = 'h2' }: Props) {
  const [flyerOpen, setFlyerOpen] = useState(false);
  const start = new Date(s.startsAt);
  const held = isHeld(s);
  const place = placeText(s, held);

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-hairline bg-panel" aria-labelledby={`sem-${s.id}`}>
      {s.flyerUrl ? (
        <>
          <button type="button" className="block bg-surface focus-visible:outline-offset-[-2px]" onClick={() => setFlyerOpen(true)} aria-label={`Perbesar flyer ${s.title}`}>
            <img src={s.flyerUrl} alt={`Flyer ${s.title}`} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-contain" />
          </button>
          <Modal open={flyerOpen} onClose={() => setFlyerOpen(false)} size="lg" title={s.title} description="Flyer seminar">
            <img src={s.flyerUrl} alt={`Flyer ${s.title}`} className="mx-auto max-h-[75vh] w-auto rounded-lg" />
          </Modal>
        </>
      ) : (
        // Tanpa flyer: blok tanggal setinggi flyer supaya kartu dalam satu baris tetap sejajar.
        <div aria-hidden className={`flex aspect-[4/5] w-full flex-col items-center justify-center ${held ? 'bg-surface text-steel' : 'bg-brand-soft text-brand-deep'}`}>
          <span className="text-body-sm font-medium uppercase">{start.toLocaleDateString('id-ID', { month: 'long' })}</span>
          <span className="text-[40px] font-semibold leading-none">{start.getDate()}</span>
          <span className="mt-1 text-caption">{start.getFullYear()}</span>
        </div>
      )}

      <div className="flex flex-1 flex-col p-3">
        <p className="flex flex-wrap items-center gap-1.5 text-caption font-medium text-steel">
          {seminarModeLabel[s.mode]}
          {held && <Badge tone="neutral">Terlaksana</Badge>}
          {s.phase === 'ongoing' && <Badge tone="success">Berlangsung</Badge>}
        </p>
        <H id={`sem-${s.id}`} className="mt-1 line-clamp-2 text-body-md font-semibold leading-snug text-ink" title={s.title}>{s.title}</H>
        {s.company && <p className="mt-0.5 truncate text-caption text-steel" title={s.company.name}>oleh {s.company.name}</p>}
        <dl className="mt-2 grid gap-0.5 text-caption">
          <div><dt className="sr-only">Waktu</dt><dd className="text-ink">{scheduleText(s)}</dd></div>
          <div><dt className="sr-only">Tempat</dt><dd className="truncate text-steel" title={place}>{place}</dd></div>
          <div>
            <dt className="sr-only">{held ? 'Peserta' : 'Kuota'}</dt>
            <dd className="text-steel">{held ? `${s.registered} peserta` : s.seatsLeft === null ? 'Kuota tidak dibatasi' : `Sisa ${s.seatsLeft} dari ${s.quota} kursi`}</dd>
          </div>
        </dl>

        <div className="mt-auto pt-3">
          {action ?? (held ? null : s.registrationOpen && onRegister ? (
            <Button className="w-full" onClick={onRegister}>Daftar</Button>
          ) : (
            <p className="rounded-md bg-surface px-2 py-2 text-center text-caption text-steel">{s.seatsLeft === 0 ? 'Kuota penuh' : 'Pendaftaran ditutup'}</p>
          ))}
        </div>
      </div>
    </article>
  );
}

function FullSeminarCard({ seminar: s, onRegister, action, headingLevel: H = 'h2' }: Props) {
  const [more, setMore] = useState(false);
  const [flyerOpen, setFlyerOpen] = useState(false);
  const long = s.description.length > 220;
  const start = new Date(s.startsAt);
  const held = isHeld(s);

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-hairline bg-panel p-5" aria-labelledby={`sem-${s.id}`}>
      {s.flyerUrl && (
        <>
          <button
            type="button"
            className="-mx-5 -mt-5 mb-5 block bg-surface focus-visible:outline-offset-[-2px]"
            onClick={() => setFlyerOpen(true)}
            aria-label={`Perbesar flyer ${s.title}`}
          >
            {/* object-contain: flyer berisi teks penting, jadi tidak boleh terpotong. */}
            <img src={s.flyerUrl} alt={`Flyer ${s.title}`} loading="lazy" decoding="async" className="aspect-[4/5] w-full object-contain" />
          </button>
          <Modal open={flyerOpen} onClose={() => setFlyerOpen(false)} size="lg" title={s.title} description="Flyer seminar">
            <img src={s.flyerUrl} alt={`Flyer ${s.title}`} className="mx-auto max-h-[75vh] w-auto rounded-lg" />
          </Modal>
        </>
      )}
      <div className="flex items-start gap-4">
        <div aria-hidden className={`flex w-14 shrink-0 flex-col items-center rounded-lg py-2 ${held ? 'bg-surface text-steel' : 'bg-brand-soft text-brand-deep'}`}>
          <span className="text-caption font-medium uppercase">{start.toLocaleDateString('id-ID', { month: 'short' })}</span>
          <span className="text-h4 font-semibold leading-none">{start.getDate()}</span>
        </div>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-caption font-medium text-steel">
            {seminarModeLabel[s.mode]}
            {held && <Badge tone="neutral">Terlaksana</Badge>}
            {s.phase === 'ongoing' && <Badge tone="success">Sedang berlangsung</Badge>}
          </p>
          <H id={`sem-${s.id}`} className="mt-0.5 text-h5 text-ink">{s.title}</H>
          {s.company && <p className="mt-0.5 text-caption text-steel">Diselenggarakan oleh {s.company.name}</p>}
        </div>
      </div>

      <dl className="mt-4 grid gap-2 text-body-sm">
        <div><dt className="sr-only">Waktu</dt><dd className="text-ink">{scheduleText(s)}</dd></div>
        {s.speaker && <div><dt className="inline text-steel">Pembicara: </dt><dd className="inline text-ink">{s.speaker}</dd></div>}
        <div>
          <dt className="inline text-steel">Tempat: </dt>
          <dd className="inline text-ink">
            {s.mode === 'online' ? (held ? 'Daring' : 'Daring (tautan diberikan setelah mendaftar)') : s.location ?? 'Diumumkan kemudian'}
          </dd>
        </div>
        {held ? (
          <div><dt className="inline text-steel">Peserta: </dt><dd className="inline text-ink">{s.registered} orang terdaftar</dd></div>
        ) : (
          <div>
            <dt className="inline text-steel">Kuota: </dt>
            <dd className="inline text-ink">{s.seatsLeft === null ? 'Tidak dibatasi' : `${s.seatsLeft} dari ${s.quota} kursi tersisa`}</dd>
          </div>
        )}
      </dl>

      <p className="mt-4 whitespace-pre-line text-body-sm text-charcoal">{long && !more ? `${s.description.slice(0, 217).trimEnd()}…` : s.description}</p>
      {long && (
        <button type="button" className="mt-1 inline-flex min-h-11 items-center self-start text-body-sm font-medium text-brand-strong underline underline-offset-4 lg:min-h-9" aria-expanded={more} onClick={() => setMore((v) => !v)}>
          {more ? 'Lebih singkat' : 'Selengkapnya'}
        </button>
      )}

      <div className="mt-auto pt-5">
        {action ?? (held ? null : s.registrationOpen && onRegister ? (
          <>
            <Button className="w-full" onClick={onRegister}>Daftar seminar</Button>
            {s.registrationDeadline && <p className="mt-2 text-center text-caption text-steel">Pendaftaran ditutup {formatDateTime(s.registrationDeadline)}</p>}
          </>
        ) : (
          <p className="rounded-lg bg-surface px-4 py-3 text-center text-body-sm text-steel">{s.seatsLeft === 0 ? 'Kuota penuh' : 'Pendaftaran ditutup'}</p>
        ))}
      </div>
    </article>
  );
}
