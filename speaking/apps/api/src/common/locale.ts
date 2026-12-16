import { Locale as PrismaLocale } from '@prisma/client';

import { DEFAULT_LOCALE, LOCALES, type Locale } from '@speakingwise/shared';

/** @speakingwise/shared 的語言字串與資料庫 enum 對照。 */
export const LOCALE_TO_ENUM: Record<Locale, PrismaLocale> = {
  'zh-TW': 'ZH_TW',
  en: 'EN',
  vi: 'VI',
};

export const ENUM_TO_LOCALE: Record<PrismaLocale, Locale> = {
  ZH_TW: 'zh-TW',
  EN: 'en',
  VI: 'vi',
};

export function toPrismaLocale(locale: Locale): PrismaLocale {
  return LOCALE_TO_ENUM[locale];
}

export function fromPrismaLocale(locale: PrismaLocale): Locale {
  return ENUM_TO_LOCALE[locale];
}

/** 把外部傳入的字串（例如 query string）收斂成支援的語言。 */
export function resolveLocale(value: string | undefined | null): Locale {
  if (value && Object.hasOwn(ENUM_TO_LOCALE, value)) {
    return fromPrismaLocale(value as PrismaLocale);
  }
  if (value && (LOCALES as readonly string[]).includes(value)) {
    return value as Locale;
  }
  return DEFAULT_LOCALE;
}
