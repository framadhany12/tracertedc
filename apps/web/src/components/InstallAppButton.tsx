import { useState } from 'react';
import { promptInstall, useInstallState } from '../lib/pwa';
import { Icon } from './icons';
import { Button, cx, Modal, Notice } from './ui';

/**
 * Menu "Instal aplikasi" (PWA).
 * - Chrome/Edge/Android: memunculkan dialog pasang bawaan browser.
 * - iPhone/iPad & browser lain: menampilkan panduan langkah demi langkah.
 * - Sudah terpasang / sedang berjalan sebagai aplikasi: tidak ditampilkan.
 */
export function InstallAppButton({ variant = 'nav', className }: { variant?: 'nav' | 'menu' | 'footer'; className?: string }) {
  const { canPrompt, installed, ios } = useInstallState();
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  if (installed) return null;

  async function onClick() {
    if (!canPrompt) return setGuide(true);
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      setBusy(false);
    }
  }

  const label = 'Instal aplikasi';
  const trigger =
    variant === 'nav' ? (
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        title="Pasang Tracer Study sebagai aplikasi di perangkat ini"
        className={cx('inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border border-control px-4 text-body-sm font-medium text-ink hover:bg-surface lg:min-h-10', className)}
      >
        <Icon name="download" className="h-4 w-4" />
        <span aria-hidden>Instal</span>
        <span className="sr-only">{label}</span>
      </button>
    ) : variant === 'menu' ? (
      <button type="button" onClick={onClick} disabled={busy} className={cx('flex min-h-11 w-full items-center gap-2 text-left text-body-md text-steel', className)}>
        <Icon name="download" className="h-4 w-4" />
        {label}
      </button>
    ) : (
      <button type="button" onClick={onClick} disabled={busy} className={cx('inline-flex min-h-11 items-center text-steel hover:text-ink', className)}>
        {label}
      </button>
    );

  return (
    <>
      {trigger}
      <Modal open={guide} onClose={() => setGuide(false)} title="Pasang Tracer Study di perangkat Anda" footer={<Button onClick={() => setGuide(false)}>Mengerti</Button>}>
        <div className="flex flex-col gap-4 text-body-sm text-charcoal">
          <p>Setelah dipasang, Tracer Study terbuka seperti aplikasi biasa dari layar utama atau menu aplikasi, tanpa bilah alamat browser.</p>
          {ios ? (
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              <li>Buka halaman ini di <strong className="text-ink">Safari</strong>.</li>
              <li>Ketuk tombol <strong className="text-ink">Bagikan</strong> (kotak dengan panah ke atas) di bilah bawah atau atas.</li>
              <li>Pilih <strong className="text-ink">Tambahkan ke Layar Utama</strong>, lalu ketuk <strong className="text-ink">Tambah</strong>.</li>
            </ol>
          ) : (
            <>
              <ol className="flex list-decimal flex-col gap-2 pl-5">
                <li>
                  <strong className="text-ink">Chrome / Edge di komputer:</strong> klik ikon pasang di ujung kanan bilah alamat, atau buka menu ⋮ → <em>Instal Tracer TEDC</em>.
                </li>
                <li>
                  <strong className="text-ink">Chrome di Android:</strong> buka menu ⋮ → <em>Instal aplikasi</em> atau <em>Tambahkan ke layar utama</em>.
                </li>
                <li>
                  <strong className="text-ink">Firefox:</strong> belum mendukung pemasangan aplikasi di komputer; gunakan Chrome atau Edge.
                </li>
              </ol>
              <Notice tone="info">Bila pilihan pasang belum muncul, muat ulang halaman sekali lalu coba lagi.</Notice>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
