import { describe, expect, it } from 'vitest';

import { en } from './dictionaries/en.js';
import { vi } from './dictionaries/vi.js';
import { zhTW } from './dictionaries/zh-TW.js';

const dictionaries = {
  'zh-TW': zhTW,
  en,
  vi,
} as const;

describe('三語字典', () => {
  const baseKeys = Object.keys(zhTW).sort();

  it.each(Object.keys(dictionaries))('%s 的 key 與繁體中文完全一致', (locale) => {
    const keys = Object.keys(dictionaries[locale as keyof typeof dictionaries]).sort();
    expect(keys).toEqual(baseKeys);
  });

  it.each(Object.keys(dictionaries))('%s 沒有空白字串', (locale) => {
    const dictionary = dictionaries[locale as keyof typeof dictionaries];
    const empty = Object.entries(dictionary)
      .filter(([, value]) => value.trim().length === 0)
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('每個語言都保留相同的插值變數', () => {
    const placeholders = (value: string) => (value.match(/\{[^}]+\}/g) ?? []).sort();

    for (const [locale, dictionary] of Object.entries(dictionaries)) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(placeholders(value), `${locale}.${key}`).toEqual(
          placeholders(zhTW[key as keyof typeof zhTW]),
        );
      }
    }
  });
  it('錄音額度及計時使用單括號插值', () => {
    for (const dictionary of Object.values(dictionaries)) {
      for (const key of ['recording.quota', 'recording.student', 'recording.examiner', 'recording.waiting'] as const) {
        expect(dictionary[key]).not.toContain('{{');
        expect(dictionary[key]).toMatch(/\{[a-z]+\}/);
      }
    }
  });
});
