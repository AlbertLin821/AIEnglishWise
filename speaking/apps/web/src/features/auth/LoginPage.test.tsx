import { beforeAll, describe, expect, it, vi } from 'vitest';

// lib/locale reads window.localStorage when it loads, so provide one before the imports run.
vi.hoisted(() => {
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.requestAnimationFrame = () => 0;
  g.cancelAnimationFrame = () => undefined;
  g.window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  };
});

import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { i18nOptions } from '@speakingwise/i18n';
import type { AccountIdentity } from '../../lib/accounts';
import { LoginPage } from './LoginPage';
import { PlatformSwitcher } from './PlatformSwitcher';

const i18n = createInstance();
beforeAll(async () => { await i18n.init({ ...i18nOptions, lng: 'zh-TW' }); });
const wrap = (node: React.ReactNode, url = '/login') =>
  renderToStaticMarkup(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={[url]}>{node}</MemoryRouter></I18nextProvider>);
const who = (platforms: AccountIdentity['platforms']): AccountIdentity =>
  ({ id: 'i1', role: 'TEACHER', name: 'Amy', account: 'amy@example.com', platforms });

describe('single login page', () => {
  it('has no Speaking/Writing platform tabs', () => {
    const html = wrap(<LoginPage />, '/login?platform=writing');
    expect(html).not.toContain('/writing/login');
    expect(html).not.toContain('學習平台');
    expect(html).toContain('speaking-email');
  });
});

describe('PlatformSwitcher', () => {
  it('is hidden when the user has a single platform', () => {
    expect(wrap(<PlatformSwitcher identity={who(['speaking'])} current="speaking" />)).toBe('');
  });
  it('shows both entries for a user on two platforms', () => {
    const html = wrap(<PlatformSwitcher identity={who(['speaking', 'writing'])} current="speaking" />);
    expect(html).toContain('Speaking');
    expect(html).toContain('Writing');
    expect(html).not.toContain('口說');
  });
});
