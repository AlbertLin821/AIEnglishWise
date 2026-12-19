import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';

import { PlatformSwitcher } from '../features/auth/PlatformSwitcher';
import { platformSwitchEntries } from '../lib/accounts';
import { ReadOnlyBanner } from '../features/auth/readOnly';
import { AppShell, cn, rememberStaffLocale, StaffAccount, StaffBrand, staffLabel, staffNavigation, StaffWorkspace } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT } from '@speakingwise/i18n';

import { useLocale } from '../lib/locale';
import { hostPlatform, managementSection, writingMenuTarget } from './managementNav';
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
  const identity = useSession((state) => state.identity);
  const role = user?.role ?? identity?.role;
  const locale = useLocale((state) => state.locale);
  const setLocale = useLocale((state) => state.setLocale);
  const { pathname, search, hash, state: routeState } = useLocation();
  const notice = (routeState as { notice?: string } | null)?.notice;
  // A roster page opened from Writing keeps Writing's menu and platform switch around it.
  const switches = platformSwitchEntries(identity);
  const host = hostPlatform(pathname, search, switches.length ? switches : identity?.platforms ?? []);

  const staff = role === 'TEACHER' || role === 'ADMIN';
  // The key of the page on screen, in the words of the staff menu of the platform that hosts it.
  const section = pathname === '/roster' || pathname.startsWith('/roster/') ? 'classes'
    : pathname === '/teaching' ? managementSection(new URLSearchParams(search), hash) : pathname.slice(1);

  useEffect(() => {
    const detail = locale === 'zh-TW'
      ? { practice: '口說作答', progress: '作答紀錄詳情' }
      : locale === 'vi'
        ? { practice: 'Trả lời bài nói', progress: 'Chi tiết bài làm' }
        : { practice: 'Speaking task', progress: 'Answer details' };
    // A staff page that is a menu destination takes its browser title from the sidebar label.
    const menuLabel = staff ? staffLabel(staffNavigation(locale, role ?? '', host), section) : undefined;
    const name = menuLabel ?? (pathname.startsWith('/practice/') ? detail.practice
      : pathname.startsWith('/progress/') ? detail.progress
        : pathname === '/settings' ? t('nav.settings')
          : pathname === '/account-security' ? t('security.title')
            : pathname === '/roster' ? t('roster.title')
              : pathname === '/roster/staff' ? t('roster.staff.title')
                : pathname === '/teaching' ? t('manage.title')
                  : t(NAV_ITEMS.find((item) => item.to === pathname)?.labelKey ?? 'nav.home'));
    document.title = `${name} | AIEnglishWise ${host === 'writing' ? 'Writing' : 'Speaking'}`;
  }, [pathname, search, hash, role, locale, t, host, staff, section]);

  const studentNav = NAV_ITEMS.filter(item => role === 'STUDENT' ? item.to !== '/materials' : item.to === '/materials');
  const navStyle = (active: boolean) => cn(
    'inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-semibold',
    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
    active ? 'bg-brand-light text-brand' : 'text-ink-soft hover:bg-slate-050 hover:text-brand',
  );
  const writingLink = (key: string, label: ReactNode, active: boolean) => {
    const target = writingMenuTarget(key);
    return target.internal
      ? <Link key={key} aria-current={active ? 'page' : undefined} to={target.to}>{label}</Link>
      : <a key={key} aria-current={active ? 'page' : undefined} href={target.to}>{label}</a>;
  };
  const workspace = host === 'writing'
    ? <StaffWorkspace current={section} platform="writing" locale={locale} role={role??''} link={writingLink}/>
    : <StaffWorkspace current={section} platform="speaking" locale={locale} role={role??''}
    link={(key,label,active)=><Link key={key} aria-current={active?'page':undefined} to={key==='materials'?'/materials':key==='classes'?'/roster':'/teaching?section='+key}>{label}</Link>}/>;
  const languageSelect = (className: string) => (
    <select className={className} aria-label={t('settings.language')} value={locale} onChange={(event) => {
      const selected = event.target.value as typeof locale;
      rememberStaffLocale(selected);
      setLocale(selected);
    }}>
      {LOCALES.map(value=><option key={value} value={value}>{LOCALE_LABELS[value]}</option>)}
    </select>
  );
  const brand = host === 'writing'
    ? <a href="/teacher/overview" className="staff-brand" aria-label="AIEnglishWise"><StaffBrand /></a>
    : <Link to="/teaching" className="staff-brand" aria-label="AIEnglishWise"><StaffBrand /></Link>;
  const nav = staff ? workspace : <>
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
      brand={staff ? brand : undefined}
      platformSwitch={switches.length ? <PlatformSwitcher identity={identity} current={host} /> : host === 'writing' ? <span className="staff-topbar__platform">Writing</span> : undefined}
      nav={nav}
      userArea={staff ? <>{languageSelect('staff-language staff-topbar__language')}<StaffAccount name={user?.name ?? identity?.name ?? ''} locale={locale}>
        {languageSelect('staff-language staff-account__language')}
        <a href="/">{locale === 'zh-TW' ? '首頁' : locale === 'vi' ? 'Trang chủ' : 'Home'}</a>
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
      </StaffAccount></> : <UserMenu />}
    >
      {(notice === 'writing' || notice === 'speaking') && <p role="status" className="mb-4 rounded-md border border-line bg-brand-lighter px-4 py-3 text-sm text-ink">{t('auth.platformNotEnabled', { platform: t(`platform.${notice}`) })}</p>}
      <ReadOnlyBanner />
      <Outlet />
    </AppShell>
  );
}
