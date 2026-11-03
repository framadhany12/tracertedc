import type { ApiError as ApiErrorBody, ErrorCode, MeResponse } from '@tracer/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode | 'NETWORK' | 'INTERNAL',
    message: string,
    public meta?: Record<string, unknown>,
  ) {
    super(message);
  }
}

// Access token hanya di memori; refresh token di cookie httpOnly yang tidak terbaca JS.
let accessToken: string | null = null;
let refreshing: Promise<MeResponse | null> | null = null;
let onSessionLost: () => void = () => {};

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const setSessionLostHandler = (fn: () => void) => {
  onSessionLost = fn;
};

export function refreshSession(): Promise<MeResponse | null> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as { accessToken: string; user: MeResponse };
      accessToken = body.accessToken;
      return body.user;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  return fetch(`/api/v1${path}`, { ...init, headers, credentials: 'same-origin' });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await send(path, init);
    if (res.status === 401 && !path.startsWith('/auth/')) {
      const user = await refreshSession();
      if (!user) {
        onSessionLost();
        throw new ApiError(401, 'UNAUTHORIZED', 'Sesi berakhir. Silakan masuk lagi.');
      }
      res = await send(path, init);
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'NETWORK', 'Tidak bisa terhubung ke server. Periksa koneksi Anda.');
  }

  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(res.status, (err.code as ErrorCode) ?? 'INTERNAL', err.message ?? 'Terjadi kesalahan.', err.meta);
  }
  return body as T;
}

export const getAccessToken = () => accessToken;

/** Multipart: Content-Type diisi browser beserta boundary. */
export const upload = <T>(path: string, form: FormData) => api<T>(path, { method: 'POST', body: form });

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Unduhan yang butuh token (template, laporan error). */
export async function download(path: string, filename: string) {
  let res = await send(path, {});
  if (res.status === 401 && (await refreshSession())) res = await send(path, {});
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as Partial<ApiErrorBody>;
    throw new ApiError(res.status, (err.code as ErrorCode) ?? 'INTERNAL', err.message ?? 'Unduhan gagal.');
  }
  saveBlob(await res.blob(), filename);
}

/** Berkas privat: minta URL bertanda tangan berumur pendek, lalu buka. */
export async function openSigned(path: string) {
  const { url } = await api<{ url: string }>(path);
  // Server mengirim Content-Disposition: attachment, jadi halaman tidak berpindah. window.open diblokir setelah await.
  window.location.assign(url);
}

export const get = <T>(path: string) => api<T>(path);
export const post = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' });
