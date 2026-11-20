import { create } from 'zustand';

import type { Locale } from '@speakingwise/shared';

import { i18next, readStoredLocale, storeLocale } from './i18n';

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useLocale = create<LocaleState>((set) => ({
  locale: readStoredLocale(),

  setLocale(locale) {
    storeLocale(locale);
    void i18next.changeLanguage(locale);
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : locale;
    set({ locale });
  },
}));
