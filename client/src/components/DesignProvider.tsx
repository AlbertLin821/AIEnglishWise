import { useEffect, useState, type ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import zhTW from '@astryxdesign/core/locales/zh-TW.generated.js';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

export default function DesignProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(() => document.documentElement.lang.startsWith('en') ? 'en' : 'zh-TW');
  useEffect(() => {
    const sync = () => setLocale(document.documentElement.lang.startsWith('en') ? 'en' : 'zh-TW');
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    sync();
    return () => observer.disconnect();
  }, []);
  return <Theme theme={neutralTheme} mode="light"><InternationalizationProvider locale={locale} messages={{ 'zh-TW': zhTW }}>{children}</InternationalizationProvider></Theme>;
}
