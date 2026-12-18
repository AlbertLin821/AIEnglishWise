import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./api', () => ({ authApi: { login: vi.fn(), logout: vi.fn(), me: vi.fn() }, refreshSession: vi.fn(), setAccessToken: vi.fn() }));
import { authApi } from './api';
import { queryClient } from './queryClient';
import { useSession } from './session';

const removed: string[] = [];
const stored: Record<string, string> = {};
vi.stubGlobal('localStorage', { removeItem: (key: string) => { removed.push(key); delete stored[key]; }, getItem: () => null, setItem: (key: string, value: string) => { stored[key] = value; } });
afterEach(() => { queryClient.clear(); useSession.setState({ status: 'anonymous', user: null }); vi.resetAllMocks(); });

describe('private data across account changes', () => {
  it('removes the previous account query data after another account signs in', async () => {
    queryClient.setQueryData(['class-results', 'old-class'], { studentName: 'previous user private result' });
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 'new-token', identity: { id: 'new-user', role: 'TEACHER', name: 'New user', account: 'new@example.com', platforms: ['speaking'] } });
    vi.mocked(authApi.me).mockResolvedValue({ id: 'new-user', name: 'New user', email: 'new@example.com', role: 'TEACHER', locale: 'zh-TW', level: null });
    await useSession.getState().signIn('new@example.com', 'Password123!');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(useSession.getState().user?.id).toBe('new-user');
  });
  it('clears cached private data even when the logout request fails', async () => {
    queryClient.setQueryData(['password-requests'], [{ email: 'private@example.com' }]);
    vi.mocked(authApi.logout).mockRejectedValue(new Error('Network disconnected'));
    await expect(useSession.getState().signOut()).rejects.toThrow('Network disconnected');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().status).toBe('anonymous');
    expect(removed).toEqual(expect.arrayContaining(['studentToken', 'student', 'token', 'teacher']));
  });
  it('clears the previous user Writing keys when a new user signs in', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 't', identity: { id: 'n', role: 'STUDENT', name: 'N', account: 'KS-1', platforms: ['writing'] } });
    removed.length = 0;
    await useSession.getState().signIn('KS-1', 'pw');
    expect(removed).toEqual(expect.arrayContaining(['studentToken', 'student', 'token', 'teacher']));
  });
  it('keeps a Writing-only account signed in without a Speaking profile', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 't', identity: { id: 'w', role: 'STUDENT', name: 'W', account: 'KS-1301', platforms: ['writing'] } });
    await useSession.getState().signIn('KS-1301', 'pw');
    expect(authApi.me).not.toHaveBeenCalled();
    expect(useSession.getState().user).toBeNull();
    expect(useSession.getState().identity?.platforms).toEqual(['writing']);
  });
  it('loads the Speaking profile for read-only Speaking history', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 't', identity: { id: 'r', role: 'STUDENT', name: 'R', account: 'KS-1302', platforms: ['writing'], historyPlatforms: ['speaking'] } });
    vi.mocked(authApi.me).mockResolvedValue({ id: 'r', name: 'R', email: 'r@example.com', role: 'STUDENT', locale: 'zh-TW', level: null });
    await useSession.getState().signIn('KS-1302', 'pw');
    expect(authApi.me).toHaveBeenCalled();
    expect(useSession.getState().user?.id).toBe('r');
  });
  it('remembers who signed in, without the token, and forgets on sign out', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ accessToken: 'secret-token', identity: { id: 'n', role: 'TEACHER', name: 'N', account: 'n@example.com', platforms: ['writing'] } });
    await useSession.getState().signIn('n@example.com', 'pw');
    expect(JSON.parse(stored.speakingSession ?? 'null')?.identity.id).toBe('n');
    expect(stored.speakingSession).not.toContain('secret-token');
    expect(useSession.getState().confirmed).toBe(true);
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    await useSession.getState().signOut();
    expect(stored.speakingSession).toBeUndefined();
  });
});
