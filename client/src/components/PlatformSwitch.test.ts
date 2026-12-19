import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PlatformSwitch from './PlatformSwitch';
import { hasBothPlatforms } from './useAccountPlatforms';

describe('Writing platform switch', () => {
  it('shows when Speaking is only readable (history) and marks that entry 僅查看紀錄', () => {
    const info = { platforms: ['writing'], historyPlatforms: ['speaking'], role: 'STUDENT' };
    expect(hasBothPlatforms(info)).toBe(true);
    const html = renderToStaticMarkup(createElement(PlatformSwitch, { info, locale: 'zh-TW' }));
    expect(html).toContain('Speaking');
    expect(html).not.toContain('口說');
    expect(html).toContain('僅查看紀錄');
  });

  it('marks Writing itself when the user is here read-only', () => {
    const info = { platforms: ['speaking'], historyPlatforms: ['writing'], role: 'STUDENT' };
    expect(hasBothPlatforms(info)).toBe(true);
    const html = renderToStaticMarkup(createElement(PlatformSwitch, { info, locale: 'en' }));
    expect(html).toContain('View records only');
  });

  it('stays hidden with one platform and no history', () => {
    expect(hasBothPlatforms({ platforms: ['writing'], historyPlatforms: [], role: 'STUDENT' })).toBe(false);
  });

  it('has no read-only mark when both platforms are enabled', () => {
    const info = { platforms: ['speaking', 'writing'], historyPlatforms: [], role: 'TEACHER' };
    const html = renderToStaticMarkup(createElement(PlatformSwitch, { info, locale: 'vi' }));
    expect(html).not.toContain('Chỉ xem');
  });
});
