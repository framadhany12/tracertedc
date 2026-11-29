import { useSyncExternalStore } from 'react';

/** Event non-standar Chrome/Edge/Android untuk memunculkan dialog pasang aplikasi. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState = {
  /** Browser siap menampilkan dialog pasang (Chrome, Edge, Android). */
  canPrompt: boolean;
  /** Sudah berjalan sebagai aplikasi terpasang. */
  installed: boolean;
  /** iPhone/iPad: pemasangan lewat menu Bagikan → Tambahkan ke Layar Utama. */
  ios: boolean;
};

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

let state: InstallState = { canPrompt: false, installed: standalone(), ios: isIos() };
const set = (patch: Partial<InstallState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

/** Dipanggil sekali sebelum React dimuat, supaya event yang datang lebih awal tidak terlewat. */
export function initPwa() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // tampilkan lewat tombol kita, bukan banner otomatis
    deferred = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    set({ canPrompt: false, installed: true });
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => set({ installed: standalone() }));

  // Service worker hanya di build produksi: di mode dev, cache bisa mengganggu hot reload Vite.
  // Browser modern tetap bisa menawarkan pemasangan tanpa service worker.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* gagal mendaftar tidak menghalangi aplikasi */
      });
    });
  }
}

/** Tampilkan dialog pasang bawaan browser. Mengembalikan true bila pengguna memasang. */
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  set({ canPrompt: false });
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === 'accepted';
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
