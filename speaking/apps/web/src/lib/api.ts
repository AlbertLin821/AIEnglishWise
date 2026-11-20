import type { AuthSession, AuthUser, Locale } from '@speakingwise/shared';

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

export function setAccessToken(token: string | null) {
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

  return new ApiError(message, response.status, details);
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
 * 用 HttpOnly cookie 換新的 access token。
 * 沒有 cookie 時後端回 204，代表目前是訪客而不是錯誤。
 */
export async function refreshSession(): Promise<AuthSession | null> {
  try {
    const session = await send<AuthSession | undefined>('/auth/refresh', { method: 'POST' }, false);

    if (!session) {
      setAccessToken(null);
      return null;
    }

    setAccessToken(session.accessToken);
    return session;
  } catch {
    setAccessToken(null);
    return null;
  }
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

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  name: string;
  locale: Locale;
}

export const authApi = {
  login: (payload: LoginPayload) => api.post<AuthSession>('/auth/login', payload),
  register: (payload: RegisterPayload) => api.post<AuthSession>('/auth/register', payload),
  logout: () => api.post<void>('/auth/logout'),
  me: () => api.get<AuthUser>('/users/me'),
  updateProfile: (payload: { name?: string; locale?: Locale; level?: string }) =>
    api.patch<AuthUser>('/users/me', payload),
};
