import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

import { AppShell, cn } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT } from '@speakingwise/i18n';

import { useLocale } from '../lib/locale';
import { managementNav, managementSection } from './managementNav';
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
  const [signingOut, setSigningOut] = useState(false);
  const user = useSession(state => state.user);
  const signOut = useSession(state => state.signOut);
  const role = useSession((state) => state.user?.role);
  const locale = useLocale((state) => state.locale);
  const setLocale = useLocale((state) => state.setLocale);
  const { pathname, search, hash } = useLocation();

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
            : pathname === '/teaching' ? (managementNav(locale, role === 'ADMIN').find(([key]) => key === managementSection(new URLSearchParams(search), hash))?.[1] ?? t('manage.title'))
              : t(NAV_ITEMS.find((item) => item.to === pathname)?.labelKey ?? 'nav.home');
    document.title = `${section} | OutWise AI Speaking`;
  }, [pathname, search, hash, role, locale, t]);

  const studentNav = role === 'STUDENT' ? NAV_ITEMS : NAV_ITEMS.filter(item => item.to === '/materials');
  const navStyle = (active: boolean) => cn(
    'inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-semibold',
    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
    active ? 'bg-brand-light text-brand' : 'text-ink-soft hover:bg-slate-050 hover:text-brand',
  );
  const staff = role === 'TEACHER' || role === 'ADMIN';
  const items = managementNav(locale, role === 'ADMIN');
  const section = managementSection(new URLSearchParams(search), hash);
  const nav = <>
    {staff && items.map(([key, label]) => {
      const active = pathname === '/teaching' && section === key;
      return <Fragment key={key}><Link to={`/teaching?section=${key}`} aria-current={active ? 'page' : undefined} className={navStyle(active)}>{label}</Link>
        {key === 'credits' && <NavLink to="/account-security" className={({ isActive }) => navStyle(isActive)}>{t('security.title')}</NavLink>}
      </Fragment>;
    })}
    {staff && <NavLink to="/settings" className={({ isActive }) => navStyle(isActive)}>{t('nav.settings')}</NavLink>}
    {studentNav.map((item) => (
      <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navStyle(isActive)}>
        {t(item.labelKey)}
      </NavLink>
    ))}
    {!staff && <a href="/writing" className={navStyle(false)}>Writing</a>}
  </>;

  return (
    <AppShell
      locale={locale}
      languageLabel={t('settings.language')}
      onLocaleChange={setLocale}
      locales={LOCALES}
      localeLabels={LOCALE_LABELS}
      localeShortLabels={LOCALE_SHORT}
      sidebar={staff}
      platformSwitch={role === 'ADMIN' && <div className="platform-switch" role="group" aria-label="Switch platform">
        <button type="button" aria-pressed="false" onClick={() => window.location.assign('/speaking/switch/writing')}>Writing</button>
        <button type="button" aria-pressed="true">Speaking</button>
      </div> || undefined}
      nav={nav}
      userArea={staff ? <>
        <a href="/" className={navStyle(false)}>{locale === 'zh-TW' ? '首頁' : locale === 'vi' ? 'Trang chủ' : 'Home'}</a>
        <span className="text-sm text-ink-soft">{user?.name}</span>
        <button type="button" className="admin-logout" disabled={signingOut} onClick={() => {
          setSigningOut(true);
          void signOut().then(() => window.location.assign('/speaking/login')).finally(() => setSigningOut(false));
        }}>{t('auth.logout')}</button>
      </> : <UserMenu />}
    >
      <Outlet />
    </AppShell>
  );
}
