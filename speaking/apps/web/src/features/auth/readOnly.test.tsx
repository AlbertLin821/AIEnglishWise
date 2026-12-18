import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// testkit first: it provides window before lib/session loads.
import { ready, render } from '../roster/testkit';

import { i18nOptions } from '@speakingwise/i18n';
import { ApiError, readOnlyAware } from '../../lib/api';
import { i18next } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { HomePage } from '../home/HomePage';
import { ReadOnlyBanner } from './readOnly';

// Static rendering reads a zustand store's initial state, so a plain selector over mutable state stands in for it.
vi.mock('../../lib/session', () => {
  const state: Record<string, unknown> = { identity: null, user: null };
  const useSession = Object.assign((select: (s: Record<string, unknown>) => unknown) => select(state), {
    setState: (patch: Record<string, unknown>) => Object.assign(state, patch),
  });
  return { useSession };
});

beforeAll(async () => {
  await ready;
  await i18next.init({ ...i18nOptions, lng: 'zh-TW' });
});
afterEach(() => useSession.setState({ identity: null, user: null }));

const NOTICE = '這個平台目前只能查看過去的作答與成績';
const as = (platforms: ('speaking' | 'writing')[], historyPlatforms: ('speaking' | 'writing')[]) =>
  useSession.setState({ identity: { id: 's', role: 'STUDENT', name: 'S', account: 'KS-1', platforms, historyPlatforms } });
const home = () => render(<QueryClientProvider client={new QueryClient()}><HomePage /></QueryClientProvider>, '/');

describe('Speaking read-only (history only)', () => {
  it('shows the read-only banner only when Speaking is history only', () => {
    as(['writing'], ['speaking']);
    expect(render(<ReadOnlyBanner />)).toContain(NOTICE);
    as(['speaking'], ['writing']);
    expect(render(<ReadOnlyBanner />)).toBe('');
  });

  it('disables the practice and mock-test starts on the home page when read-only', () => {
    as(['writing'], ['speaking']);
    const html = home();
    expect(html).not.toContain('href="/practice"');
    expect(html).not.toContain('href="/mock"');
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
    as(['speaking'], []);
    expect(home()).toContain('href="/practice"');
  });

  it('maps 403 PLATFORM_READ_ONLY to the read-only message', () => {
    const error = readOnlyAware(new ApiError('This platform is read-only for your account', 403, { code: 'PLATFORM_READ_ONLY' }));
    expect(error.message).toContain(NOTICE);
    expect(readOnlyAware(new ApiError('Nope', 403, { code: 'OTHER' })).message).toBe('Nope');
  });
});
