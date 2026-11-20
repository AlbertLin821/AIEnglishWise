import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

import { AppShell, cn } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT } from '@speakingwise/i18n';

import { useLocale } from '../lib/locale';
import { UserMenu } from './UserMenu';
import { useSession } from '../lib/session';

const NAV_ITEMS = [
  { to: '/', labelKey: 'nav.home', end: true },
  { to: '/practice', labelKey: 'nav.practice', end: false },
  { to: '/mock', labelKey: 'nav.mock', end: false },
  { to: '/progress', labelKey: 'nav.progress', end: false },
  { to: '/materials', labelKey: 'nav.materials', end: false },
] as const;

export function AppLayout() {
  const { t } = useTranslation();
  const role = useSession((state) => state.user?.role);
  const locale = useLocale((state) => state.locale);
  const setLocale = useLocale((state) => state.setLocale);
  const { pathname } = useLocation();

  useEffect(() => {
    const detail = locale === 'zh-TW'
      ? { practice: '口說作答', progress: '作答紀錄詳情' }
      : locale === 'vi'
        ? { practice: 'Trả lời bài nói', progress: 'Chi tiết bài làm' }
        : { practice: 'Speaking task', progress: 'Answer details' };
    const section = pathname.startsWith('/practice/') ? detail.practice
      : pathname.startsWith('/progress/') ? detail.progress
        : pathname === '/settings' ? t('nav.settings')
          : pathname === '/account-security' ? t('security.title')
            : pathname === '/teaching' ? t('manage.title')
              : t(NAV_ITEMS.find((item) => item.to === pathname)?.labelKey ?? 'nav.home');
    document.title = `${section} | OutWise AI Speaking`;
  }, [pathname, locale, t]);

  const nav = <>{(role === 'TEACHER' || role === 'ADMIN') && <NavLink to="/teaching" className="inline-flex h-14 shrink-0 items-center px-3 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">{t('manage.title')}</NavLink>}{NAV_ITEMS.map((item) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'inline-flex h-14 shrink-0 items-center whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
          isActive
            ? 'border-brand text-white'
            : 'border-transparent text-white/70 hover:border-white/30 hover:text-white',
        )
      }
    >
      {t(item.labelKey)}
    </NavLink>
  ))}<a href="/writing" className="inline-flex h-14 shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-white/70 hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">Writing</a></>;

  return (
    <AppShell
      locale={locale}
      onLocaleChange={setLocale}
      locales={LOCALES}
      localeLabels={LOCALE_LABELS}
      localeShortLabels={LOCALE_SHORT}
      nav={nav}
      userArea={<UserMenu />}
    >
      <Outlet />
    </AppShell>
  );
}
