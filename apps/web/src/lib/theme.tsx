import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'tracer-theme';

const media = () => window.matchMedia('(prefers-color-scheme: dark)');
const resolve = (mode: ThemeMode) => (mode === 'system' ? (media().matches ? 'dark' : 'light') : mode);

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

const ThemeContext = createContext<{ mode: ThemeMode; resolved: 'light' | 'dark'; setMode: (m: ThemeMode) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readMode);
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolve(readMode()));

  useEffect(() => {
    const apply = () => {
      const r = resolve(mode);
      document.documentElement.dataset.theme = r;
      setResolved(r);
    };
    apply();
    if (mode !== 'system') return;
    const m = media();
    m.addEventListener('change', apply);
    return () => m.removeEventListener('change', apply);
  }, [mode]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    try {
      if (m === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, m);
    } catch {
      // Penyimpanan diblokir (mode privat): tema tetap berlaku untuk sesi ini.
    }
  }, []);

  return <ThemeContext.Provider value={{ mode, resolved, setMode }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme di luar ThemeProvider');
  return ctx;
}
