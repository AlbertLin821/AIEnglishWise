import type { AuthUser, Locale } from '@speakingwise/shared';

import { accountsLogin, accountsLogout, accountsRefresh, type Session } from './accounts';
import { i18next } from './i18n';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? `${import.meta.env.BASE_URL}api`;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let accessToken: string | null = null;
let pendingRefresh: Promise<Session | null> | null = null;

export function setAccessToken(token: string | null) {
  pendingRefresh = null;
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function parseError(response: Response): Promise<ApiError> {
  let details: unknown;
  let message = `Request failed with status ${response.status}`;

  try {
    const body = await response.json();
    details = body;
    if (typeof body?.message === 'string') {
      message = body.message;
    } else if (Array.isArray(body?.message)) {
      message = body.message.join(', ');
    }
  } catch {
    // 回應不是 JSON，保留預設訊息
  }

  return readOnlyAware(new ApiError(message, response.status, details));
}

/** A write refused because Speaking is read-only for this account gets the read-only notice, not a generic error. */
export function readOnlyAware(error: ApiError): ApiError {
  const code = (error.details as { code?: unknown } | undefined)?.code;
  if (error.status !== 403 || code !== 'PLATFORM_READ_ONLY') return error;
  return new ApiError(i18next.t('platform.readOnlyNotice'), error.status, error.details);
}

async function send<T>(
  path: string,
  init: RequestInit,
  retryOnUnauthorized: boolean,
  format: 'json' | 'blob' = 'json',
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  // On a fresh page load the token is still being fetched; waiting for it saves a refused request.
  if (!accessToken && pendingRefresh) await pendingRefresh;
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && retryOnUnauthorized) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return send<T>(path, init, false, format);
    }
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await (format === 'blob' ? response.blob() : response.json())) as T;
}

/**
 * 用帳號中心的 HttpOnly cookie 換新的 access token。
 * 沒有有效 cookie 時回 null，代表目前是訪客而不是錯誤。
 */
export function refreshSession(): Promise<Session | null> {
  if (pendingRefresh) return pendingRefresh;
  const request = accountsRefresh().then((session) => {
    if (pendingRefresh !== request) return null;
    accessToken = session?.accessToken ?? null;
    return session;
  }).finally(() => {
    if (pendingRefresh === request) pendingRefresh = null;
  });
  pendingRefresh = request;
  return request;
}

export const api = {
  form: <T>(path: string, body: FormData) => send<T>(path, { method: 'POST', body }, true),
  blob: (path: string) => send<Blob>(path, { method: 'GET' }, true, 'blob'),
  get: <T>(path: string) => send<T>(path, { method: 'GET' }, true),
  post: <T>(path: string, body?: unknown) =>
    send<T>(
      path,
      { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) },
      true,
    ),
  patch: <T>(path: string, body: unknown) =>
    send<T>(path, { method: 'PATCH', body: JSON.stringify(body) }, true),
  put: <T>(path: string, body: unknown) =>
    send<T>(path, { method: 'PUT', body: JSON.stringify(body) }, true),
  delete: <T>(path: string) => send<T>(path, { method: 'DELETE' }, true),
};

export const authApi = {
  login: (account: string, password: string) => accountsLogin(account, password),
  logout: () => accountsLogout(),
  me: () => api.get<AuthUser>('/users/me'),
  updateProfile: (payload: { name?: string; locale?: Locale; level?: string }) =>
    api.patch<AuthUser>('/users/me', payload),
};
