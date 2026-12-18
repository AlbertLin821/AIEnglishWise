import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

import { PlatformSwitcher } from '../features/auth/PlatformSwitcher';
import { platformSwitchEntries } from '../lib/accounts';
import { ReadOnlyBanner } from '../features/auth/readOnly';
import { AppShell, cn, StaffWorkspace, StaffAccount } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT } from '@speakingwise/i18n';

import { useLocale } from '../lib/locale';
import { hostPlatform, managementNav, managementSection, writingMenuTarget } from './managementNav';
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
  const identity = useSession((state) => state.identity);
  const locale = useLocale((state) => state.locale);
  const setLocale = useLocale((state) => state.setLocale);
  const { pathname, search, hash, state: routeState } = useLocation();
  const notice = (routeState as { notice?: string } | null)?.notice;
  // A roster page opened from Writing keeps Writing's menu and platform switch around it.
  const host = hostPlatform(pathname, search, platformSwitchEntries(identity));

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
            : pathname === '/roster' ? t('roster.title')
              : pathname === '/roster/staff' ? t('roster.staff.title')
            : pathname === '/teaching' ? (managementNav(locale, role === 'ADMIN').find(([key]) => key === managementSection(new URLSearchParams(search), hash))?.[1] ?? t('manage.title'))
              : t(NAV_ITEMS.find((item) => item.to === pathname)?.labelKey ?? 'nav.home');
    document.title = `${section} | AIEnglishWise ${host === 'writing' ? 'Writing' : 'Speaking'}`;
  }, [pathname, search, hash, role, locale, t, host]);

  const studentNav = NAV_ITEMS.filter(item => role === 'STUDENT' ? item.to !== '/materials' : item.to === '/materials');
  const navStyle = (active: boolean) => cn(
    'inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-semibold',
    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
    active ? 'bg-brand-light text-brand' : 'text-ink-soft hover:bg-slate-050 hover:text-brand',
  );
  const staff = role === 'TEACHER' || role === 'ADMIN';
  const section = pathname==='/teaching' ? managementSection(new URLSearchParams(search), hash) : pathname==='/roster' ? 'classes' : pathname==='/roster/staff' ? 'roles' : pathname.slice(1);
  const writingLink = (key: string, label: ReactNode, active: boolean) => {
    const target = writingMenuTarget(key);
    return target.internal
      ? <Link key={key} aria-current={active ? 'page' : undefined} to={target.to}>{label}</Link>
      : <a key={key} aria-current={active ? 'page' : undefined} href={target.to}>{label}</a>;
  };
  const workspace=(tabs=false)=>host === 'writing'
    ? <StaffWorkspace current={pathname === '/roster/staff' ? 'teachers' : 'classes'} platform="writing" tabs={tabs} locale={locale} role={role??''} link={writingLink}/>
    : <StaffWorkspace current={section} platform="speaking" tabs={tabs} locale={locale} role={role??''}
    link={(key,label,active)=><Link key={key} aria-current={active?'page':undefined} to={key==='materials'?'/materials':key==='classes'?'/roster':key==='roles'?'/roster/staff':'/teaching?section='+key}>{label}</Link>}/>;
  const nav = staff ? workspace() : <>
    {studentNav.map((item) => (
      <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navStyle(isActive)}>
        {t(item.labelKey)}
      </NavLink>
    ))}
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
      platformSwitch={platformSwitchEntries(identity).length ? <PlatformSwitcher identity={identity} current={host} /> : undefined}
      nav={nav}
      userArea={staff ? <StaffAccount name={user?.name??''} locale={locale}>
        <select className="staff-language" aria-label={t('settings.language')} value={locale} onChange={e=>setLocale(e.target.value as typeof locale)}>
          {LOCALES.map(value=><option key={value} value={value}>{LOCALE_LABELS[value]}</option>)}
        </select>
        <a href="/" className={navStyle(false)}>{locale === 'zh-TW' ? '首頁' : locale === 'vi' ? 'Trang chủ' : 'Home'}</a>
        {host === 'writing'
          ? <a href="/teacher/security">{locale==='vi'?'Đổi mật khẩu của tôi':locale==='en'?'Change my password':'修改我的密碼'}</a>
          : <>
            <Link to="/settings">{locale==='vi'?'Hồ sơ và tùy chọn':locale==='en'?'Profile & preferences':'個人資料與偏好'}</Link>
            <Link to="/account-security">{locale==='vi'?'Đổi mật khẩu của tôi':locale==='en'?'Change my password':'修改我的密碼'}</Link>
          </>}
        <button type="button" className="admin-logout" disabled={signingOut} onClick={() => {
          setSigningOut(true);
          void signOut().then(() => window.location.assign('/speaking/login')).finally(() => setSigningOut(false));
        }}>{t('auth.logout')}</button>
      </StaffAccount> : <UserMenu />}
    >
      {staff && workspace(true)}
      {(notice === 'writing' || notice === 'speaking') && <p role="status" className="mb-4 rounded-md border border-line bg-brand-lighter px-4 py-3 text-sm text-ink">{t('auth.platformNotEnabled', { platform: t(`platform.${notice}`) })}</p>}
      <ReadOnlyBanner />
      <Outlet />
    </AppShell>
  );
}
