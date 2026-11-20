export const LOCALES = ['zh-TW', 'en', 'vi'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'zh-TW';

/**
 * 語言名稱以該語言自身書寫，切換介面時不需要跟著翻譯。
 */
export const LOCALE_LABELS: Record<Locale, string> = {
  'zh-TW': '繁體中文',
  en: 'English',
  vi: 'Tiếng Việt',
};

/** i18next 使用的資源命名空間前綴，後端產生內容時要對齊。 */
export const LOCALE_SHORT: Record<Locale, string> = {
  'zh-TW': 'ZH',
  en: 'EN',
  vi: 'VI',
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}
