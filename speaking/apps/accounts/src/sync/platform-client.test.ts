import { afterEach, describe, expect, it, vi } from 'vitest';

import { HttpPlatformClient } from './platform-client.js';

const config = {
  getOrThrow: (key: string) => (key === 'ACCOUNTS_INTERNAL_KEY' ? 'k' : 'http://platform'),
};

function respond(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
}

describe('HttpPlatformClient', () => {
  afterEach(() => vi.unstubAllGlobals());
  const client = new HttpPlatformClient(config as never);
  const classBody = { name: 'C', schoolName: 'S', enabled: false, teachers: [], studentIds: [] };

  it('accepts localId null for a class push (closed class the platform never had)', async () => {
    respond({ localId: null });
    await expect(client.putClass('writing', 'c1', classBody)).resolves.toEqual({ localId: null });
  });

  it('still requires a localId for an identity push', async () => {
    respond({ localId: null });
    await expect(
      client.putIdentity('writing', 'i1', { role: 'STUDENT', account: 'A', name: 'A', authVersion: 0, enabled: true, readOnly: false, disabled: false }),
    ).rejects.toThrow(/no localId/);
  });

  it('rejects a class push answer without a localId field', async () => {
    respond({});
    await expect(client.putClass('writing', 'c1', classBody)).rejects.toThrow(/no localId/);
  });
});
