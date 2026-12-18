/**
 * The Writing client's bridge to the account center. The account center issues the access
 * token; Writing keeps it in the same localStorage keys it always used.
 */
export type WritingRole = 'student' | 'teacher' | 'admin';

const ACCOUNTS_BASE = '/accounts/api';
const SESSION_KEYS = ['studentToken', 'student', 'token', 'teacher'] as const;

export const LOGIN_URL = '/speaking/login?platform=writing';

export async function establishWritingSession(accessToken: string): Promise<WritingRole> {
  const response = await fetch('/api/auth/session', { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) throw new Error(`Writing session rejected (${response.status})`);
  const session = await response.json();
  if (!['student', 'teacher', 'admin'].includes(session?.role)) throw new Error('Invalid Writing session');
  for (const key of SESSION_KEYS) localStorage.removeItem(key);
  if (session.role === 'student') {
    localStorage.setItem('studentToken', accessToken);
    localStorage.setItem('student', JSON.stringify(session.student));
  } else {
    localStorage.setItem('token', accessToken);
    localStorage.setItem('teacher', JSON.stringify(session.teacher));
  }
  return session.role;
}

let renewing: Promise<string | null> | null = null;

/**
 * Trades the httpOnly refresh cookie for a new access token and rewrites whichever token
 * key is in use. Refresh tokens rotate, so concurrent callers share one request.
 */
export function renewWritingToken(): Promise<string | null> {
  if (renewing) return renewing;
  renewing = (async () => {
    try {
      const response = await fetch(`${ACCOUNTS_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
      if (!response.ok) return null;
      const accessToken: unknown = (await response.json())?.accessToken;
      if (typeof accessToken !== 'string' || !accessToken) return null;
      const key = localStorage.getItem('studentToken') !== null ? 'studentToken'
        : localStorage.getItem('token') !== null ? 'token' : null;
      if (!key) return null;
      localStorage.setItem(key, accessToken);
      return accessToken;
    } catch {
      return null;
    }
  })().finally(() => { renewing = null; });
  return renewing;
}

/** `historyPlatforms`: read-only platforms where only past work can be viewed. */
export interface WritingPlatformInfo { platforms: string[]; historyPlatforms: string[]; role: string }

/** Shared with the Speaking app (same origin), which writes it before it sends the user here. */
const PLATFORMS_KEY = 'accountPlatforms';

/** The last known answer, so the switcher is there on the first paint instead of after a request. */
export function cachedPlatforms(): WritingPlatformInfo | null {
  try {
    const value = JSON.parse(localStorage.getItem(PLATFORMS_KEY) ?? 'null');
    return Array.isArray(value?.platforms) && Array.isArray(value?.historyPlatforms) ? { platforms: value.platforms, historyPlatforms: value.historyPlatforms, role: String(value.role) } : null;
  } catch {
    return null;
  }
}

let inFlight: { token: string; result: Promise<WritingPlatformInfo | null> } | null = null;

/** Which platforms the signed-in account may use (or only read), for the switcher. Null when unavailable. */
export function fetchPlatforms(token: string): Promise<WritingPlatformInfo | null> {
  // The header, the layout and some pages all ask at once; one request answers them all.
  if (inFlight?.token === token) return inFlight.result;
  const result = loadPlatforms(token).finally(() => { if (inFlight?.result === result) inFlight = null; });
  inFlight = { token, result };
  return result;
}

async function loadPlatforms(token: string): Promise<WritingPlatformInfo | null> {
  try {
    const response = await fetch(`${ACCOUNTS_BASE}/me`, { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' });
    if (!response.ok) return null;
    const me = await response.json();
    if (!Array.isArray(me?.platforms)) return null;
    const historyPlatforms = Array.isArray(me.historyPlatforms) ? me.historyPlatforms : [];
    const info = { platforms: me.platforms, historyPlatforms, role: String(me.role) };
    localStorage.setItem(PLATFORMS_KEY, JSON.stringify(info));
    return info;
  } catch {
    return null;
  }
}

export function clearWritingSession() {
  for (const key of SESSION_KEYS) localStorage.removeItem(key);
  localStorage.removeItem(PLATFORMS_KEY);
  // The Speaking app remembers who was signed in under this key (same origin).
  localStorage.removeItem('speakingSession');
}

/** Ends the account center session and clears both apps' local state. */
export async function accountsLogout(): Promise<void> {
  try {
    await fetch(`${ACCOUNTS_BASE}/auth/logout`, { method: 'POST', credentials: 'include' });
  } catch {
    // Local state is cleared even when the request is lost.
  } finally {
    clearWritingSession();
  }
}

export async function changeAccountPassword(token: string, current: string, next: string): Promise<void> {
  const response = await fetch(`${ACCOUNTS_BASE}/auth/change-password`, {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ current, next }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw Object.assign(new Error(typeof body?.message === 'string' ? body.message : 'Password change failed'), { status: response.status });
  }
}

async function postJson(path: string, body: unknown): Promise<void> {
  const response = await fetch(`${ACCOUNTS_BASE}${path}`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(typeof data?.message === 'string' ? data.message : 'Request failed'), { status: response.status });
  }
}

export const requestStudentPasswordReset = (account: string) => postJson('/roster/password-requests', { account });
export const requestStaffPasswordReset = (email: string) => postJson('/auth/forgot', { email });
export const resetStaffPassword = (email: string, code: string, password: string) =>
  postJson('/auth/reset', { email, code, password });

export interface StudentPasswordRequest {
  id: string;
  studentId: string;
  account: string;
  name: string;
  createdAt: string;
  classes: { id: string; name: string }[];
}

async function authorized(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${ACCOUNTS_BASE}${path}`, {
    ...init, credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(typeof data?.message === 'string' ? data.message : 'Request failed'), {
      status: response.status,
      code: typeof data?.code === 'string' ? data.code : undefined,
    });
  }
  return response;
}

/** Staff may sign in with a name of their own besides the email. */
export async function fetchLoginName(token: string): Promise<{ account: string; loginName: string | null }> {
  const me = await (await authorized('/me', token)).json();
  return { account: String(me.account ?? ''), loginName: typeof me.loginName === 'string' ? me.loginName : null };
}

/** An empty name removes it. Fails with code LOGIN_NAME_TAKEN or INVALID_LOGIN_NAME. */
export async function saveLoginName(token: string, loginName: string | null): Promise<string | null> {
  const response = await authorized('/me/login-name', token, { method: 'PUT', body: JSON.stringify({ loginName }) });
  const body = await response.json();
  return typeof body.loginName === 'string' ? body.loginName : null;
}

export async function listStudentPasswordRequests(token: string): Promise<StudentPasswordRequest[]> {
  return (await authorized('/roster/password-requests', token)).json();
}

/** Puts the student back on the default password, which also closes their open request. They choose a new one at the next sign-in. */
export async function resetStudentPassword(token: string, studentId: string): Promise<void> {
  await authorized(`/roster/students/${encodeURIComponent(studentId)}/reset-password`, token, { method: 'POST' });
}
