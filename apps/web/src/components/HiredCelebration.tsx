import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { get } from '../lib/api';
import type { AlumniApplication } from '../lib/types';
import { Button, Modal } from './ui';

const SEEN_KEY = 'hired-announced';

function readSeen(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function markSeen(id: string, seen: string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seen, id])].slice(-50)));
  } catch {
    // Tanpa penyimpanan pengumuman bisa muncul lagi setelah muat ulang; bannernya di Lamaran saya tetap ada.
  }
}

/** Lamaran berstatus diterima yang pengumumannya belum ditutup alumni di perangkat ini. */
export function pendingCelebration(apps: AlumniApplication[] | undefined, seen: string[]) {
  return apps?.find((a) => a.status === 'hired' && !seen.includes(String(a.id))) ?? null;
}

/**
 * Pengumuman "Selamat, Anda diterima" untuk alumni: muncul sekali per lamaran yang diterima, di halaman mana pun.
 * Banner permanennya ada di kartu lamaran (Lamaran saya).
 */
export function HiredCelebration() {
  const navigate = useNavigate();
  const location = useLocation();
  const [seen, setSeen] = useState(readSeen);
  // Kunci sama dengan halaman Lamaran saya, jadi status baru dari realtime langsung ikut terbaca.
  const apps = useQuery({
    queryKey: ['applications'],
    queryFn: () => get<AlumniApplication[]>('/alumni/applications'),
    retry: false,
    refetchInterval: 120_000,
  });
  const app = pendingCelebration(apps.data, seen);
  if (!app) return null;

  const close = () => {
    markSeen(String(app.id), seen);
    setSeen((s) => [...s, String(app.id)]);
  };
  const recorded = app.careerEntries.length > 0;

  return (
    <Modal
      open
      onClose={close}
      title="Selamat, Anda diterima!"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Tutup
          </Button>
          {!recorded && (
            <Button
              onClick={() => {
                close();
                if (location.pathname !== '/lamaran') navigate('/lamaran');
              }}
            >
              Catat ke riwayat karier
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <div aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success">
          <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
            <path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3" />
          </svg>
        </div>
        <p className="text-body-md text-ink">
          Lamaran Anda untuk posisi <strong>{app.jobPosting.title}</strong> di <strong>{app.jobPosting.company.name}</strong> diterima.
        </p>
        <p className="text-body-sm text-charcoal">
          Selamat atas pencapaian ini dan sukses untuk langkah karier Anda berikutnya.
          {!recorded && ' Catat pekerjaan ini ke riwayat karier agar kampus dapat melaporkan capaian lulusan.'}
        </p>
      </div>
    </Modal>
  );
}
