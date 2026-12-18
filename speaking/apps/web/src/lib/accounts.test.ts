import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  accountsLogin,
  accountsLogout,
  accountsRefresh,
  establishWritingSession,
  isHistoryOnly,
  profileGate,
  platformSwitchEntries,
  resolvePlatformLanding,
  writingLanding,
  type AccountIdentity,
} from './accounts';

const identity = (platforms: AccountIdentity['platforms']): AccountIdentity => ({
  id: 'i1', role: 'TEACHER', name: 'Amy', account: 'amy@example.com', platforms,
});
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('resolvePlatformLanding', () => {
  it('goes to the requested platform when it is enabled', () => {
    expect(resolvePlatformLanding(['speaking', 'writing'], 'writing')).toEqual({ platform: 'writing', notice: null });
  });
  it('falls back to the first enabled platform with a notice for the missing one', () => {
    expect(resolvePlatformLanding(['speaking'], 'writing')).toEqual({ platform: 'speaking', notice: 'writing' });
  });
  it('uses the first enabled platform when nothing is requested', () => {
    expect(resolvePlatformLanding(['writing'], null)).toEqual({ platform: 'writing', notice: null });
  });
  it('returns no platform when none is enabled', () => {
    expect(resolvePlatformLanding([], 'speaking')).toEqual({ platform: null, notice: null });
  });
  it('ignores an unknown requested platform', () => {
    expect(resolvePlatformLanding(['speaking'], 'grammar')).toEqual({ platform: 'speaking', notice: null });
  });
  it('lands on a read-only history platform when it is explicitly requested', () => {
    expect(resolvePlatformLanding(['speaking'], 'writing', ['writing'])).toEqual({ platform: 'writing', notice: null });
  });
  it('prefers an enabled platform over history when nothing is requested', () => {
    expect(resolvePlatformLanding(['speaking'], null, ['writing'])).toEqual({ platform: 'speaking', notice: null });
  });
  it('lands on history when no platform is enabled, so past work stays readable', () => {
    expect(resolvePlatformLanding([], null, ['writing'])).toEqual({ platform: 'writing', notice: null });
  });
});

describe('read-only history in the switcher and profile gate', () => {
  const withHistory = { ...identity(['speaking']), role: 'STUDENT' as const, historyPlatforms: ['writing' as const] };
  it('lists a history-only platform as a switch entry', () => {
    expect(platformSwitchEntries(withHistory)).toEqual(['speaking', 'writing']);
    expect(isHistoryOnly(withHistory, 'writing')).toBe(true);
    expect(isHistoryOnly(withHistory, 'speaking')).toBe(false);
  });
  it('treats read-only Speaking as Speaking access in the profile gate', () => {
    const readOnlySpeaking = { ...identity(['writing']), historyPlatforms: ['speaking' as const] };
    expect(profileGate(readOnlySpeaking, null)).toBe('error');
    expect(profileGate(identity(['writing']), null)).toBe('writing');
  });
});

describe('platformSwitchEntries', () => {
  it('is empty for a single platform so the switcher stays hidden', () => {
    expect(platformSwitchEntries(identity(['speaking']))).toEqual([]);
  });
  it('lists both enabled platforms in a fixed order', () => {
    expect(platformSwitchEntries(identity(['writing', 'speaking']))).toEqual(['speaking', 'writing']);
  });
  it('is empty without an identity', () => {
    expect(platformSwitchEntries(null)).toEqual([]);
  });
});

describe('account center calls', () => {
  it('logs in against the account center with the cookie enabled', async () => {
    const session = { accessToken: 'tok', identity: identity(['speaking']) };
    const fetchMock = vi.fn().mockResolvedValue(json(200, session));
    vi.stubGlobal('fetch', fetchMock);
    await expect(accountsLogin('amy@example.com', 'pw')).resolves.toEqual(session);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/accounts/api/auth/login');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body)).toEqual({ account: 'amy@example.com', password: 'pw' });
  });
  it('rejects login with the response status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { message: 'no' })));
    await expect(accountsLogin('a', 'b')).rejects.toMatchObject({ status: 401 });
  });
  it('refresh returns null for a guest', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, {})));
    await expect(accountsRefresh()).resolves.toBeNull();
  });
  it('logout posts to the account center', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal('fetch', fetchMock);
    await accountsLogout();
    expect(fetchMock.mock.calls[0]![0]).toBe('/accounts/api/auth/logout');
  });
});

describe('profileGate', () => {
  const who = (platforms: AccountIdentity['platforms']) => identity(platforms);
  it('sends a Writing-only account to Writing', () => {
    expect(profileGate(who(['writing']), null)).toBe('writing');
  });
  it('shows an error with retry, not a redirect, when a Speaking account has no profile', () => {
    expect(profileGate(who(['speaking']), null)).toBe('error');
    expect(profileGate(who(['speaking', 'writing']), null)).toBe('error');
  });
  it('lets an account with a profile through', () => {
    expect(profileGate(who(['speaking']), { id: 'u' } as never)).toBe('ok');
  });
});

describe('establishWritingSession renewal', () => {
  it('renews once on 401 and retries with the new token', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, { role: 'admin', teacher: { id: 1 } }));
    vi.stubGlobal('fetch', fetchMock);
    const renew = vi.fn().mockResolvedValue('fresh');
    await expect(establishWritingSession('stale', renew)).resolves.toBe('admin');
    expect(renew).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[1]![1].headers.Authorization).toBe('Bearer fresh');
    expect(store.get('token')).toBe('fresh');
  });
  it('fails when renewal gives no token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, {})));
    await expect(establishWritingSession('stale', async () => null)).rejects.toMatchObject({ status: 401 });
  });
});

describe('writingLanding', () => {
  it('returns to the Writing page that was asked for when it belongs to the role', () => {
    expect(writingLanding('teacher', '/teacher/results?classId=3')).toBe('/teacher/results?classId=3');
    expect(writingLanding('admin', '/teacher/system')).toBe('/teacher/system');
    expect(writingLanding('student', '/student/practice/9/intro')).toBe('/student/practice/9/intro');
  });

  it('goes to the role home when nothing was asked for', () => {
    expect(writingLanding('teacher', null)).toBe('/teacher/overview');
    expect(writingLanding('student', '')).toBe('/student/exams');
  });

  it('ignores a page of the other role, a sign-in page and anything outside Writing', () => {
    expect(writingLanding('student', '/teacher/results')).toBe('/student/exams');
    expect(writingLanding('teacher', '/student/exams')).toBe('/teacher/overview');
    expect(writingLanding('teacher', '/teacher/login')).toBe('/teacher/overview');
    expect(writingLanding('student', '/student/forgot-password')).toBe('/student/exams');
    expect(writingLanding('teacher', '//evil.example/teacher/')).toBe('/teacher/overview');
    expect(writingLanding('teacher', 'https://evil.example/teacher/')).toBe('/teacher/overview');
  });
});
