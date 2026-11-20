import { en } from './dictionaries/en.js';
import { vi } from './dictionaries/vi.js';
import { zhTW } from './dictionaries/zh-TW.js';

export const resources = {
  'zh-TW': { translation: zhTW },
  en: { translation: en },
  vi: { translation: vi },
} as const;

/**
 * 字典是平面 key（含句點），因此關閉 i18next 的 key 與 namespace 分隔符，
 * 讓 'nav.practice' 被當成一個完整 key，而不是 namespace nav 底下的 practice。
 *
 * 插值預設用 {{ }}，但字典裡寫的是 {count} 這種單括號，所以要改寫前綴後綴。
 */
export const i18nOptions = {
  resources,
  fallbackLng: 'en',
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
} as const;
