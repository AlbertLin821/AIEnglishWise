import { vi } from 'vitest';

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
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { i18nOptions } from '@speakingwise/i18n';

const i18n = createInstance();
export const ready = i18n.init({ ...i18nOptions, lng: 'zh-TW' });

export function render(node: ReactNode, url = '/roster'): string {
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>
    </I18nextProvider>,
  );
}
