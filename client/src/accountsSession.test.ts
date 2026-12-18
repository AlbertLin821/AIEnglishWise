import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { establishWritingSession, fetchPlatforms, renewWritingToken } from './accountsSession';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
  };
}
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });
afterEach(() => vi.unstubAllGlobals());

describe('renewWritingToken', () => {
  it('replaces studentToken when the student key is in use', async () => {
    localStorage.setItem('studentToken', 'old');
    localStorage.setItem('student', '{}');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { accessToken: 'new', identity: {} })));
    await expect(renewWritingToken()).resolves.toBe('new');
    expect(localStorage.getItem('studentToken')).toBe('new');
    expect(localStorage.getItem('token')).toBeNull();
  });
  it('replaces token when the teacher key is in use', async () => {
    localStorage.setItem('token', 'old');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { accessToken: 'new', identity: {} })));
    await renewWritingToken();
    expect(localStorage.getItem('token')).toBe('new');
    expect(localStorage.getItem('studentToken')).toBeNull();
  });
  it('returns null and leaves storage alone when the refresh cookie is rejected', async () => {
    localStorage.setItem('token', 'old');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, {})));
    await expect(renewWritingToken()).resolves.toBeNull();
    expect(localStorage.getItem('token')).toBe('old');
  });
  it('shares one refresh between concurrent callers', async () => {
    localStorage.setItem('token', 'old');
    const fetchMock = vi.fn().mockResolvedValue(json(200, { accessToken: 'new', identity: {} }));
    vi.stubGlobal('fetch', fetchMock);
    await Promise.all([renewWritingToken(), renewWritingToken()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('fetchPlatforms', () => {
  it('returns enabled and read-only history platforms from /me', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { role: 'STUDENT', platforms: ['writing'], historyPlatforms: ['speaking'] })));
    await expect(fetchPlatforms('tok')).resolves.toEqual({ platforms: ['writing'], historyPlatforms: ['speaking'], role: 'STUDENT' });
  });
  it('treats a missing historyPlatforms as none', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { role: 'TEACHER', platforms: ['writing'] })));
    await expect(fetchPlatforms('tok')).resolves.toEqual({ platforms: ['writing'], historyPlatforms: [], role: 'TEACHER' });
  });
});

describe('establishWritingSession', () => {
  it('stores a student session under the student keys', async () => {
    localStorage.setItem('token', 'stale');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { role: 'student', student: { id: 3, name: 'Kid' }, readOnly: false })));
    await expect(establishWritingSession('tok')).resolves.toBe('student');
    expect(localStorage.getItem('studentToken')).toBe('tok');
    expect(JSON.parse(localStorage.getItem('student')!)).toEqual({ id: 3, name: 'Kid' });
    expect(localStorage.getItem('token')).toBeNull();
  });
  it('stores an admin session under the teacher keys', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(200, { role: 'admin', teacher: { id: 1, role: 'admin' } })));
    await expect(establishWritingSession('tok')).resolves.toBe('admin');
    expect(localStorage.getItem('token')).toBe('tok');
    expect(JSON.parse(localStorage.getItem('teacher')!)).toEqual({ id: 1, role: 'admin' });
  });
  it('throws when the Writing API rejects the token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, {})));
    await expect(establishWritingSession('bad')).rejects.toThrow();
  });
});
