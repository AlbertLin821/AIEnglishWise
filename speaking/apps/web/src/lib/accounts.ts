/**
 * Browser client for the account center (`/accounts/api`).
 * The access token it issues is the bearer for both Speaking and Writing APIs.
 */
export type PlatformKey = 'speaking' | 'writing';

export interface AccountIdentity {
  id: string;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  name: string;
  account: string;
  platforms: PlatformKey[];
  /** Read-only platforms: only past work can be viewed there. */
  historyPlatforms?: PlatformKey[];
  /** Staff only, from `/me`: a second name to sign in with besides the email. */
  loginName?: string | null;
}

export interface Session {
  accessToken: string;
  identity: AccountIdentity;
}

export class AccountsError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'AccountsError';
  }
}

const ACCOUNTS_BASE: string = import.meta.env?.VITE_ACCOUNTS_BASE_URL ?? '/accounts/api';
const ORDER: PlatformKey[] = ['speaking', 'writing'];

async function failure(response: Response): Promise<AccountsError> {
  let message = `Request failed with status ${response.status}`;
  let code: string | undefined;
  let details: Record<string, unknown> = {};
  try {
    const body = await response.json();
    if (typeof body?.message === 'string') message = body.message;
    if (typeof body?.code === 'string') code = body.code;
    if (body && typeof body === 'object') details = body;
  } catch {
    // The body was not JSON, keep the default message.
  }
  return new AccountsError(message, response.status, code, details);
}

async function post<T>(path: string, body?: unknown, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${ACCOUNTS_BASE}${path}`, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await failure(response);
  return (response.status === 204 ? undefined : await response.json().catch(() => undefined)) as T;
}

export function accountsLogin(account: string, password: string): Promise<Session> {
  return post<Session>('/auth/login', { account, password });
}

/** True when the password was right but is still the shared default, so a new one has to be chosen first. */
export const needsNewPassword = (error: unknown) => error instanceof AccountsError && error.code === 'PASSWORD_CHANGE_REQUIRED';

/** Replaces the default password at the first sign-in and signs in with the new one. */
export function accountsSetInitialPassword(account: string, current: string, next: string): Promise<Session> {
  return post<Session>('/auth/initial-password', { account, current, next });
}

/** Staff only. An empty name removes it. */
export async function accountsSetLoginName(token: string, loginName: string | null): Promise<{ loginName: string | null }> {
  const response = await fetch(`${ACCOUNTS_BASE}/me/login-name`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    credentials: 'include',
    body: JSON.stringify({ loginName }),
  });
  if (!response.ok) throw await failure(response);
  return response.json();
}

/** Restores a session from the httpOnly cookie. Null means the visitor is a guest. */
export async function accountsRefresh(): Promise<Session | null> {
  try {
    const session = await post<Session | undefined>('/auth/refresh');
    return session?.accessToken ? session : null;
  } catch {
    return null;
  }
}

export function accountsLogout(): Promise<void> {
  return post<void>('/auth/logout');
}

export async function accountsMe(token: string): Promise<AccountIdentity> {
  const response = await fetch(`${ACCOUNTS_BASE}/me`, { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export function accountsChangePassword(token: string, current: string, next: string): Promise<void> {
  return post<void>('/auth/change-password', { current, next }, token);
}

export function accountsForgot(email: string): Promise<void> {
  return post<void>('/auth/forgot', { email });
}

export function accountsReset(email: string, code: string, password: string): Promise<void> {
  return post<void>('/auth/reset', { email, code, password });
}

/** Students have no email, so the request goes to their teachers. The API always answers 202. */
export function requestStudentPassword(account: string): Promise<void> {
  return post<void>('/roster/password-requests', { account });
}

export interface PlatformLanding {
  platform: PlatformKey | null;
  /** Set when the requested platform is not enabled; names the platform that was asked for. */
  notice: PlatformKey | null;
}

/**
 * A read-only history platform is a landing target when it is asked for (?platform= or the
 * switcher), or when nothing is enabled, so past work stays readable.
 */
export function resolvePlatformLanding(
  platforms: readonly PlatformKey[],
  requested: string | null,
  history: readonly PlatformKey[] = [],
): PlatformLanding {
  const want = ORDER.find((key) => key === requested) ?? null;
  if (want && (platforms.includes(want) || history.includes(want))) return { platform: want, notice: null };
  const first = platforms[0] ?? ORDER.find((key) => history.includes(key)) ?? null;
  return { platform: first, notice: first && want ? want : null };
}

/** Platforms the user may open, read-only history included, in a fixed order. */
function reachablePlatforms(identity: AccountIdentity): PlatformKey[] {
  const history = identity.historyPlatforms ?? [];
  return ORDER.filter((key) => identity.platforms.includes(key) || history.includes(key));
}

/** True when the platform is only open for viewing past work. */
export function isHistoryOnly(identity: AccountIdentity | null, key: PlatformKey): boolean {
  return !!identity && !identity.platforms.includes(key) && (identity.historyPlatforms ?? []).includes(key);
}

/** Entries for the switcher; empty (hidden) unless the user can reach more than one platform. */
export function platformSwitchEntries(identity: AccountIdentity | null): PlatformKey[] {
  if (!identity) return [];
  const entries = reachablePlatforms(identity);
  return entries.length > 1 ? entries : [];
}

/**
 * Fills the Writing client's localStorage keys from the shared access token, the same way
 * the Writing client does when it signs in. Returns where the user should land in Writing.
 */
export async function establishWritingSession(
  accessToken: string,
  /** Called once when the token is rejected; returns a fresh token or null. */
  renew?: () => Promise<string | null>,
): Promise<'student' | 'teacher' | 'admin'> {
  const load = (token: string) => fetch('/api/auth/session', { headers: { Authorization: `Bearer ${token}` } });
  let response = await load(accessToken);
  if (response.status === 401 && renew) {
    const fresh = await renew();
    if (fresh) {
      accessToken = fresh;
      response = await load(fresh);
    }
  }
  if (!response.ok) throw new AccountsError('Writing session unavailable', response.status);
  const session = await response.json();
  if (!['admin', 'teacher', 'student'].includes(session?.role)) throw new AccountsError('Invalid Writing session', 500);
  for (const key of ['studentToken', 'student', 'token', 'teacher', 'accountPlatforms']) localStorage.removeItem(key);
  if (session.role === 'student') {
    localStorage.setItem('studentToken', accessToken);
    localStorage.setItem('student', JSON.stringify(session.student));
  } else {
    localStorage.setItem('token', accessToken);
    localStorage.setItem('teacher', JSON.stringify(session.teacher));
  }
  return session.role;
}

export function clearWritingSession() {
  for (const key of ['studentToken', 'student', 'token', 'teacher']) localStorage.removeItem(key);
}

export function writingHome(role: 'student' | 'teacher' | 'admin') {
  return role === 'student' ? '/student/exams' : '/teacher/overview';
}

/** Where to go in Writing after sign in: the page that was asked for when it belongs to this role, otherwise the role's home. */
export function writingLanding(role: 'student' | 'teacher' | 'admin', next: string | null) {
  const area = role === 'student' ? '/student/' : '/teacher/';
  const authPage = /^\/(?:student|teacher)\/(?:login|forgot-password|reset-password)(?:[/?#]|$)/;
  return next && next.startsWith(area) && !authPage.test(next) ? next : writingHome(role);
}

/**
 * Decides what to do when the session has no Speaking profile.
 * 'writing': the account has no Speaking access, so go to Writing.
 * 'error': Speaking access exists but the profile failed to load, so offer a retry.
 */
export function profileGate(identity: AccountIdentity | null, user: unknown): 'ok' | 'writing' | 'error' {
  if (user) return 'ok';
  return identity && !reachablePlatforms(identity).includes('speaking') ? 'writing' : 'error';
}
