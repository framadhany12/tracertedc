import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, Checkbox, EmptyState, ErrorState, Field, Input, Loading, Modal, Notice, Select } from '../../components/ui';
import { get, post } from '../../lib/api';
import { scheduleText, SeminarCard } from '../../components/seminar/SeminarCard';
import { participantTypeLabel } from '../../lib/labels';
import type { PublicSeminar, SeminarParticipantType, SeminarRegistrationResult } from '../../lib/types';
import { PublicLayout } from './PublicLayout';

export function PublicSeminarsPage() {
  const query = useQuery({ queryKey: ['public-seminars'], queryFn: () => get<PublicSeminar[]>('/public/seminars') });
  const [selected, setSelected] = useState<PublicSeminar | null>(null);
  const upcoming = (query.data ?? []).filter((s) => s.phase !== 'completed');
  const past = (query.data ?? []).filter((s) => s.phase === 'completed');
  const { hash } = useLocation();
  // Tautan /seminar#riwayat dari beranda: gulir setelah data termuat.
  useEffect(() => {
    if (hash && query.data) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, query.data]);

  return (
    <PublicLayout>
      <section className="hero-sky">
        <div className="mx-auto max-w-[1200px] px-4 pb-10 pt-12 sm:px-6 lg:pt-16">
          <p className="text-body-sm font-medium text-brand-deep">Seminar</p>
          <h1 className="mt-3 max-w-[760px] text-[30px] font-semibold leading-[1.15] tracking-[-0.8px] text-ink sm:text-[40px]">
            Seminar dan kelas karier, terbuka untuk umum
          </h1>
          <p className="mt-3 max-w-[640px] text-body-md text-charcoal">
            Alumni, mahasiswa, perusahaan, dan masyarakat umum bisa ikut. Daftar cukup dengan nama dan email, tanpa membuat akun.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-4 pb-20 pt-8 sm:px-6">
        {query.isPending ? (
          <Loading what="seminar" />
        ) : query.isError ? (
          <ErrorState error={query.error} retry={() => query.refetch()} />
        ) : (
          <>
            <section aria-labelledby="seminar-mendatang">
              <h2 id="seminar-mendatang" className="text-h4">Seminar mendatang</h2>
              {upcoming.length ? (
                <ul className="mt-5 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {upcoming.map((s) => (
                    <li key={s.id} id={`seminar-${s.id}`} className="scroll-mt-24 rounded-xl target:ring-2 target:ring-brand-strong">
                      <SeminarCard seminar={s} headingLevel="h3" onRegister={() => setSelected(s)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-5">
                  <EmptyState title="Belum ada seminar terjadwal">Jadwal seminar berikutnya tampil di sini begitu kampus mengumumkannya.</EmptyState>
                </div>
              )}
            </section>

            {past.length > 0 && (
              <section id="riwayat" aria-labelledby="seminar-riwayat" className="mt-16 scroll-mt-20">
                <h2 id="seminar-riwayat" className="text-h4">Riwayat seminar</h2>
                <p className="mt-1 text-body-md text-steel">Seminar yang telah dilaksanakan Politeknik TEDC.</p>
                <ul className="mt-5 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {past.map((s) => (
                    <li key={s.id} id={`seminar-${s.id}`} className="scroll-mt-24 rounded-xl target:ring-2 target:ring-brand-strong">
                      <SeminarCard seminar={s} headingLevel="h3" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <RegisterModal seminar={selected} onClose={() => setSelected(null)} />
    </PublicLayout>
  );
}

const emptyForm = { name: '', email: '', phone: '', institution: '', participantType: '' as SeminarParticipantType | '', consent: false };

function RegisterModal({ seminar, onClose }: { seminar: PublicSeminar | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(emptyForm);
  const register = useMutation({
    mutationFn: () =>
      post<SeminarRegistrationResult>(`/public/seminars/${seminar!.id}/register`, {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        institution: form.institution.trim() || undefined,
        participantType: form.participantType,
        consent: form.consent,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['public-seminars'] }),
  });
  const close = () => {
    setForm(emptyForm);
    register.reset();
    onClose();
  };
  const set = (k: 'name' | 'email' | 'phone' | 'institution') => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const done = register.data;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    register.mutate();
  }

  return (
    <Modal
      open={!!seminar}
      onClose={close}
      title={done ? 'Pendaftaran berhasil' : 'Daftar seminar'}
      description={seminar?.title}
      footer={done ? <Button onClick={close}>Selesai</Button> : undefined}
    >
      {done ? (
        <div className="flex flex-col gap-4">
          <Notice tone="success" title="Anda terdaftar">Simpan informasi di bawah ini. Panitia bisa menghubungi Anda lewat email yang didaftarkan.</Notice>
          <dl className="grid gap-2 text-body-sm">
            <div><dt className="inline text-steel">Waktu: </dt><dd className="inline text-ink">{scheduleText(done)}</dd></div>
            {done.location && <div><dt className="inline text-steel">Tempat: </dt><dd className="inline text-ink">{done.location}</dd></div>}
            {done.meetingUrl && (
              <div>
                <dt className="inline text-steel">Tautan daring: </dt>
                <dd className="inline break-all">
                  <a href={done.meetingUrl} target="_blank" rel="noreferrer noopener" className="text-brand-strong underline underline-offset-4">{done.meetingUrl}</a>
                </dd>
              </div>
            )}
          </dl>
        </div>
      ) : (
        <form id="seminar-register" className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
          <Field label="Nama lengkap" required>
            {(p) => <Input {...p} value={form.name} onChange={set('name')} autoComplete="name" />}
          </Field>
          <Field label="Email" required>
            {(p) => <Input {...p} type="email" value={form.email} onChange={set('email')} autoComplete="email" />}
          </Field>
          <Field label="Nomor HP / WhatsApp">
            {(p) => <Input {...p} type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder="62812xxxxxxx" />}
          </Field>
          <Field label="Kategori peserta" required>
            {(p) => (
              <Select {...p} value={form.participantType} onChange={(e) => setForm((f) => ({ ...f, participantType: e.target.value as SeminarParticipantType }))}>
                <option value="" disabled>Pilih kategori</option>
                {Object.entries(participantTypeLabel).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Instansi / kampus / perusahaan">
            {(p) => <Input {...p} value={form.institution} onChange={set('institution')} autoComplete="organization" />}
          </Field>
          <Checkbox
            label="Saya setuju data ini dipakai panitia/penyelenggara untuk keperluan seminar."
            hint="Data hanya dilihat admin kampus dan penyelenggara seminar ini, dan tidak dibagikan ke pihak lain."
            checked={form.consent}
            onChange={(e) => setForm((f) => ({ ...f, consent: e.target.checked }))}
          />
          {register.error && <Notice tone="error">{(register.error as Error).message}</Notice>}
          <Button type="submit" busy={register.isPending} disabled={!form.name.trim() || !form.email.trim() || !form.participantType || !form.consent}>
            Kirim pendaftaran
          </Button>
        </form>
      )}
    </Modal>
  );
}
