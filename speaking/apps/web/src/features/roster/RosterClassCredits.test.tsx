import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { RosterClassCredits, classCreditsKey } from './RosterClassCredits';
import { creditApi, type ClassDetail } from './roster-api';
import { ready, render } from './testkit';

beforeAll(() => ready);
afterEach(() => vi.unstubAllGlobals());

const base: ClassDetail = {
  id: 'c1', name: '模擬一班', schoolId: 's1', platforms: ['speaking', 'writing'],
  speakingOverride: null, writingOverride: null, speakingLocalId: 'sp-uuid', writingLocalId: null,
  teachers: [], students: [],
};

function view(detail: ClassDetail, balances: { speaking: number | null | undefined; writing: number | null | undefined }) {
  const client = new QueryClient();
  client.setQueryData(classCreditsKey(detail), balances);
  return render(<QueryClientProvider client={client}><RosterClassCredits detail={detail} /></QueryClientProvider>);
}

describe('RosterClassCredits', () => {
  // The redesign shows points as a short summary in the word 點數; the grant forms moved into the dialog that 加點 opens.
  it('shows each platform balance in points, 尚未同步 for a missing local id, and keeps the grant forms behind 加點', () => {
    const html = view(base, { speaking: 12, writing: undefined });
    expect(html).toContain('班級點數');
    expect(html).toContain('12 點');
    expect(html).not.toContain('份');
    expect(html).toContain('尚未同步');
    expect(html).not.toContain('<form');
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*>加點</);
  });

  it('explains a class still on teacher credits and a platform closed for the class', () => {
    const html = view({ ...base, platforms: ['speaking'] }, { speaking: null, writing: undefined });
    expect(html).toContain('目前沿用老師的點數');
    expect(html).toContain('未對本班開放');
  });
});

describe('creditApi class calls', () => {
  it('reads both class balances by platform local id and grants through each platform API', async () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/account-security/') ? { remaining: 5 } : { remaining: null }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(creditApi.classBalances({ speakingLocalId: 'sp', writingLocalId: '7' })).resolves.toEqual({ speaking: 5, writing: null });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([expect.stringMatching(/\/api\/account-security\/credits\/classes\/sp$/), '/api/teachers/classes/7/credits']);
    fetchMock.mockClear();
    await creditApi.grantClass('speaking', 'sp', 3, 'r1');
    await creditApi.grantClass('writing', '7', 4, 'r2');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([expect.stringMatching(/\/api\/account-security\/credits\/classes\/sp\/grants$/), '/api/teachers/classes/7/credits']);
  });
});
