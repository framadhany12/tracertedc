import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { SeminarCard } from '../../components/seminar/SeminarCard';
import { isPortalLocked, PortalLocked } from '../../components/status';
import { Button, EmptyState, ErrorState, Loading, Modal, Notice, PageHeader } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { AlumniSeminar } from '../../lib/types';

/** Seminar untuk alumni: terbuka tanpa syarat kuesioner, daftar sekali klik memakai data profil. */
export function AlumniSeminarsPage() {
  const query = useQuery({ queryKey: ['alumni-seminars'], queryFn: () => get<{ email: string | null; seminars: AlumniSeminar[] }>('/alumni/seminars') });
  const [confirming, setConfirming] = useState<AlumniSeminar | null>(null);

  if (query.isPending) return <Loading what="seminar" />;
  if (isPortalLocked(query.error)) return <PortalLocked />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  const { email, seminars } = query.data;
  const upcoming = seminars.filter((s) => s.phase !== 'completed');
  const past = seminars.filter((s) => s.phase === 'completed');
  const mineCount = upcoming.filter((s) => s.myRegistration).length;

  return (
    <>
      <PageHeader eyebrow="Karier" title="Seminar">
        Seminar dan kelas karier dari kampus. Daftar langsung memakai data profil Anda{email ? ` (${email})` : ''}.
      </PageHeader>

      {!email && (
        <div className="mb-6">
          <Notice tone="warn" title="Email belum ada">Lengkapi email di profil supaya bisa mendaftar seminar.</Notice>
        </div>
      )}

      <section aria-labelledby="alumni-seminar-mendatang">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="alumni-seminar-mendatang" className="text-h5">Akan datang</h2>
          {mineCount > 0 && <p className="text-body-sm text-steel">Anda terdaftar di {mineCount} seminar</p>}
        </div>
        {upcoming.length ? (
          <ul className="mt-4 grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
            {upcoming.map((s) => (
              <li key={s.id}>
                <SeminarCard seminar={s} headingLevel="h3" action={<AlumniAction seminar={s} canRegister={!!email} onRegister={() => setConfirming(s)} />} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4">
            <EmptyState title="Belum ada seminar terjadwal">Anda mendapat notifikasi saat kampus mengumumkan seminar baru.</EmptyState>
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="alumni-seminar-riwayat" className="mt-12">
          <h2 id="alumni-seminar-riwayat" className="text-h5">Telah terlaksana</h2>
          <ul className="mt-4 grid gap-6 md:grid-cols-2 2xl:grid-cols-3">
            {past.map((s) => (
              <li key={s.id}>
                <SeminarCard
                  seminar={s}
                  headingLevel="h3"
                  action={s.myRegistration ? <p className="rounded-lg bg-surface px-4 py-3 text-center text-body-sm text-ink">Anda terdaftar di seminar ini</p> : <span />}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmModal seminar={confirming} onClose={() => setConfirming(null)} />
    </>
  );
}

function AlumniAction({ seminar: s, canRegister, onRegister }: { seminar: AlumniSeminar; canRegister: boolean; onRegister: () => void }) {
  if (s.myRegistration) {
    return (
      <div className="rounded-lg bg-success-soft px-4 py-3 text-body-sm">
        <p className="font-medium text-ink">Anda sudah terdaftar</p>
        {s.meetingUrl && (
          <a href={s.meetingUrl} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex min-h-11 items-center break-all text-brand-strong underline underline-offset-4 lg:min-h-9">
            Buka tautan ruang daring
          </a>
        )}
      </div>
    );
  }
  if (!s.registrationOpen) {
    return <p className="rounded-lg bg-surface px-4 py-3 text-center text-body-sm text-steel">{s.seatsLeft === 0 ? 'Kuota penuh' : 'Pendaftaran ditutup'}</p>;
  }
  return (
    <>
      <Button className="w-full" disabled={!canRegister} onClick={onRegister}>Daftar seminar</Button>
      {s.registrationDeadline && <p className="mt-2 text-center text-caption text-steel">Pendaftaran ditutup {formatDateTime(s.registrationDeadline)}</p>}
    </>
  );
}

function ConfirmModal({ seminar, onClose }: { seminar: AlumniSeminar | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const register = useMutation({
    mutationFn: () => post(`/alumni/seminars/${seminar!.id}/register`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alumni-seminars'] });
      queryClient.invalidateQueries({ queryKey: ['public-seminars'] });
      close();
    },
  });
  const close = () => {
    register.reset();
    onClose();
  };
  return (
    <Modal
      open={!!seminar}
      onClose={close}
      title="Daftar seminar?"
      description={seminar?.title}
      footer={
        <>
          <Button variant="ghost" onClick={close}>Batal</Button>
          <Button busy={register.isPending} onClick={() => register.mutate()}>Ya, daftarkan saya</Button>
        </>
      }
    >
      <p className="text-body-sm text-charcoal">Nama, email, nomor HP, dan prodi dari profil Anda dikirim ke panitia seminar.</p>
      {register.error && <div className="mt-3"><Notice tone="error">{(register.error as Error).message}</Notice></div>}
    </Modal>
  );
}
