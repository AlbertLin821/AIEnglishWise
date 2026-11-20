import { useEffect, useState, type ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import zhTW from '@astryxdesign/core/locales/zh-TW.generated.js';
import viVN from '@astryxdesign/core/locales/vi-VN.generated.js';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

export function DesignProvider({ children }: { children: ReactNode }) {
  const readLocale = () => document.documentElement.lang.startsWith('vi') ? 'vi-VN' : document.documentElement.lang.startsWith('en') ? 'en' : 'zh-TW';
  const [locale, setLocale] = useState(readLocale);
  useEffect(() => {
    const observer = new MutationObserver(() => setLocale(readLocale()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => observer.disconnect();
  }, []);
  return <Theme theme={neutralTheme} mode="light"><InternationalizationProvider locale={locale} messages={{ 'zh-TW': zhTW, 'vi-VN': viVN }}>{children}</InternationalizationProvider></Theme>;
}
