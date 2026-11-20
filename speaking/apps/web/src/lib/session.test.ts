import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./api', () => ({ authApi: { login: vi.fn(), logout: vi.fn() }, refreshSession: vi.fn(), setAccessToken: vi.fn() }));
import { authApi } from './api';
import { queryClient } from './queryClient';
import { useSession } from './session';

afterEach(() => { queryClient.clear(); useSession.setState({ status: 'anonymous', user: null }); vi.resetAllMocks(); });

describe('private data across account changes', () => {
  it('removes the previous account query data after another account signs in', async () => {
    queryClient.setQueryData(['class-results', 'old-class'], { studentName: 'previous user private result' });
    vi.mocked(authApi.login).mockResolvedValue({ user: { id: 'new-user', name: 'New user', email: 'new@example.com', role: 'TEACHER', locale: 'zh-TW', level: null }, accessToken: 'new-token', expiresIn: 900 });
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
  });
});
