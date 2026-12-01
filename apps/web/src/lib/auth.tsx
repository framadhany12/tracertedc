import type { MeResponse } from '@tracer/shared';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post, refreshSession, setAccessToken, setSessionLostHandler } from './api';

export type LoginResult = { kind: 'ok'; user: MeResponse } | { kind: '2fa'; challenge: string };

interface Session {
  accessToken: string;
  user: MeResponse;
}

interface AuthState {
  user: MeResponse | null;
  ready: boolean;
  login: (identifier: string, password: string) => Promise<LoginResult>;
  loginTwoFactor: (challenge: string, code: string) => Promise<MeResponse>;
  /** Dipakai halaman aktivasi yang langsung mengembalikan sesi. */
  startSession: (session: Session) => void;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
  /** "Login as" akun admin jurusan/prodi (super admin & admin universitas). */
  impersonate: (userId: string) => Promise<void>;
  /** Akhiri "login as" dan kembali ke akun asli. */
  stopImpersonation: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSessionLostHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    refreshSession().then((me) => {
      setUser(me);
      setReady(true);
    });
  }, []);

  const startSession = useCallback((s: Session) => {
    setAccessToken(s.accessToken);
    setUser(s.user);
  }, []);

  const login = useCallback(
    async (identifier: string, password: string): Promise<LoginResult> => {
      const res = await post<Session | { twoFactorRequired: true; challenge: string }>('/auth/login', { identifier, password });
      if ('twoFactorRequired' in res) return { kind: '2fa', challenge: res.challenge };
      startSession(res);
      return { kind: 'ok', user: res.user };
    },
    [startSession],
  );

  const loginTwoFactor = useCallback(
    async (challenge: string, code: string) => {
      const res = await post<Session>('/auth/2fa/login', { challenge, code });
      startSession(res);
      return res.user;
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => undefined);
    setAccessToken(null);
    setUser(null);
  }, []);

  // Dipanggil setelah aksi yang mengubah gate (submit tracer, ajukan verifikasi, aktifkan 2FA).
  const reload = useCallback(async () => setUser(await get<MeResponse>('/auth/me')), []);

  // Ganti akun = muat ulang halaman penuh: cache data, koneksi realtime, dan filter milik akun sebelumnya ikut bersih.
  // Cookie refresh sudah diganti server, jadi muatan ulang langsung masuk sebagai akun yang baru.
  const switchTo = useCallback((s: Session) => {
    startSession(s);
    window.location.assign(homePathFor(s.user));
  }, [startSession]);
  const impersonate = useCallback(async (userId: string) => switchTo(await post<Session>(`/auth/impersonate/${userId}`)), [switchTo]);
  const stopImpersonation = useCallback(async () => switchTo(await post<Session>('/auth/impersonation/stop')), [switchTo]);

  const value = useMemo(
    () => ({ user, ready, login, loginTwoFactor, startSession, logout, reload, impersonate, stopImpersonation }),
    [user, ready, login, loginTwoFactor, startSession, logout, reload, impersonate, stopImpersonation],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth dipakai di luar AuthProvider');
  return ctx;
}

export function homePathFor(user: MeResponse) {
  if (user.twoFactorSetupRequired || user.mustChangePassword) return '/keamanan';
  if (user.role === 'alumni') return user.tracerCompleted ? '/beranda' : '/tracer';
  if (user.role === 'employer') return user.companyStatus === 'approved' ? '/rekrutmen' : '/perusahaan';
  // Admin tracer & super admin mendarat di dasbor statistik (cakupan mengikuti akun).
  return '/admin/statistik';
}
