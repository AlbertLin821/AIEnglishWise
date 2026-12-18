import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, api, getAccessToken, refreshSession, setAccessToken } from './api';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setAccessToken(null);
});

describe('api client', () => {
  it('multipart 上傳重試會保留音檔與瀏覽器產生的 boundary', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'fresh', user: {}, expiresIn: 900 }))
      .mockResolvedValueOnce(jsonResponse(200, { id: 'recording' }));
    vi.stubGlobal('fetch', fetchMock);
    const form = new FormData();
    form.append('file', new Blob(['audio'], { type: 'audio/webm' }), 'answer.webm');
    expect(await api.form('/recordings/attempts/id', form)).toEqual({ id: 'recording' });
    const [, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(init.body).toBe(form);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fresh');
  });
  it('錄音回放在 token 過期後仍以 blob 格式重試', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'fresh', user: {}, expiresIn: 900 }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'audio/webm' } }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = await api.blob('/recordings/id/audio');
    expect(result.type).toBe('audio/webm');
    expect([...new Uint8Array(await result.arrayBuffer())]).toEqual([1, 2, 3]);
    const [, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fresh');
  });
  it('帶上 access token 發出請求', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    setAccessToken('token-123');
    await api.get('/users/me');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer token-123');
    expect(init.credentials).toBe('include');
  });

  it('401 時先用 cookie 換 token 再重試一次', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'fresh', user: {}, expiresIn: 900 }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.get('/users/me');

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/auth/refresh');
  });

  it('shares one rotating refresh cookie between concurrent 401 responses', async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) return jsonResponse(200, { accessToken: 'fresh' });
      return new Headers(init.headers).get('Authorization') === 'Bearer fresh'
        ? jsonResponse(200, { ok: true })
        : jsonResponse(401, { message: 'Unauthorized' });
    });
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('expired');
    await expect(Promise.all([api.get('/users/me'), api.get('/classes')]))
      .resolves.toEqual([{ ok: true }, { ok: true }]);
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(getAccessToken()).toBe('fresh');
  });

  it('allows a new refresh after an unsuccessful attempt', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(401, {}))
      .mockResolvedValueOnce(jsonResponse(200, { accessToken: 'new' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(Promise.all([refreshSession(), refreshSession()])).resolves.toEqual([null, null]);
    await expect(refreshSession()).resolves.toMatchObject({ accessToken: 'new' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ignores a refresh from a previous session after changing accounts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, { accessToken: 'old' })));
    const pending = refreshSession();
    setAccessToken('new');
    await expect(pending).resolves.toBeNull();
    expect(getAccessToken()).toBe('new');
  });

  it('refresh 也失敗時拋出 ApiError', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Unauthorized' }))
      .mockResolvedValueOnce(jsonResponse(401, { message: 'Invalid refresh token' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get('/users/me')).rejects.toBeInstanceOf(ApiError);
  });

  it('錯誤訊息取自後端回應', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(400, { message: 'Validation failed' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.get('/bad')).rejects.toThrow('Validation failed');
  });
});
