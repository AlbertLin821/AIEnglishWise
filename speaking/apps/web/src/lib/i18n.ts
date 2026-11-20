import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { i18nOptions, LOCALES } from '@speakingwise/i18n';
import type { Locale } from '@speakingwise/shared';

export const LOCALE_STORAGE_KEY = 'sw.locale';

export function readStoredLocale(): Locale {
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  return LOCALES.includes(stored as Locale) ? (stored as Locale) : 'zh-TW';
}

export function storeLocale(locale: Locale) {
  window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
}

export async function setupI18n(locale: Locale) {
  await i18next.use(initReactI18next).init({
    ...i18nOptions,
    lng: locale,
    fallbackLng: 'en',
  });

  document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : locale;

  return i18next;
}

export { i18next };
