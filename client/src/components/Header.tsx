import React from 'react';
import { StaffAccount, StaffBrand } from '../../../speaking/packages/ui/src/components/StaffWorkspace';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useSidebar } from './SidebarContext';
import StudentLanguageSwitch from './StudentLanguageSwitch';
import TeacherLanguageSwitch from './TeacherLanguageSwitch';
import { PLATFORM_NAME } from '../brand';
import { accountsLogout, LOGIN_URL } from '../accountsSession';
import PlatformSwitch from './PlatformSwitch';
import { hasBothPlatforms, useAccountPlatforms } from './useAccountPlatforms';

const Header: React.FC = () => {
  const location = useLocation();
  const { locale: studentLocale, t: tStudent } = useStudentLocale();
  const { interfaceLocale: teacherLocale, t: tTeacher } = useTeacherLocale();
  const { available: sidebarAvailable, open: sidebarOpen, toggle: toggleSidebar } = useSidebar();
  const teacherData = localStorage.getItem('teacher');
  let teacher = null;
  try { teacher = teacherData ? JSON.parse(teacherData) : null; } catch { /* Invalid saved session is treated as signed out. */ }
  const authSurface = /\/(?:login|forgot-password|reset-password)$/.test(location.pathname);
  if (authSurface) teacher = null;

  const studentSurface = location.pathname === '/' || location.pathname === '/writing' || location.pathname.startsWith('/student');
  const teacherSurface = location.pathname.startsWith('/teacher');
  const vi = teacherSurface && teacherLocale==='vi';
  const useTeacherI18n = teacherSurface && teacherLocale === 'en';
  const useStudentI18n = studentSurface && studentLocale === 'en';
  const tHeader = useTeacherI18n ? tTeacher : tStudent;
  const navI18n = useTeacherI18n || useStudentI18n;

  const platformInfo = useAccountPlatforms();
  const handleLogout = async () => {
    // One sign out for both platforms: the cookie is revoked and both apps' local state is cleared.
    await accountsLogout();
    window.location.assign(LOGIN_URL);
  };
  // Signed-in students outside a running exam or practice get the full student menu.
  const signedInStudent = !authSurface && studentSurface && !!localStorage.getItem('studentToken');
  const studentNav = signedInStudent && !location.pathname.startsWith('/student/exam/') && !location.pathname.startsWith('/student/practice/');
  // The same name as the Speaking shell gives its menu button (AppShell labels.open), in three languages.
  const menuLabel = vi ? 'Mở menu' : useTeacherI18n ? 'Open menu' : '開啟選單';
  const logoutButton = (
    <button type="button" onClick={handleLogout} className="btn btn-sm btn-secondary header-logout">
      {vi ? 'Đăng xuất' : navI18n ? tHeader('header.logout') : '登出'}
    </button>
  );
  const [menuOpen, setMenuOpen] = React.useState(false);
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  const navRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => setMenuOpen(false), [location.pathname]);
  React.useEffect(() => {
    if (!menuOpen) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      if (!navRef.current?.contains(target) && !toggleRef.current?.contains(target)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      toggleRef.current?.focus();
    };
    const wide = window.matchMedia('(min-width: 961px)');
    const close = () => setMenuOpen(false);
    wide.addEventListener('change', close);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      wide.removeEventListener('change', close);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [menuOpen]);

  // Staff top bar: the same dark bar the Speaking app builds in AppShell, styled by staff-shell.css.
  if (teacherSurface && teacher) {
    const both = !!platformInfo && hasBothPlatforms(platformInfo);
    return (
      <header className="header staff-topbar">
        <div className="container container--fluid header-inner header-inner--responsive staff-topbar__inner">
          <div className="header-left staff-topbar__start">
            {sidebarAvailable ? (
              <button
                type="button"
                className="header-hamburger staff-topbar__menu"
                onClick={toggleSidebar}
                aria-controls="teacher-dashboard-menu"
                aria-expanded={sidebarOpen}
                aria-label={menuLabel}
              >
                <Menu size={22} aria-hidden="true" />
              </button>
            ) : null}
            <Link to="/teacher/overview" className="staff-brand" aria-label={PLATFORM_NAME}><StaffBrand /></Link>
            {both ? <PlatformSwitch info={platformInfo} locale={teacherLocale} /> : <span className="staff-topbar__platform">Writing</span>}
          </div>
          <div className="staff-topbar__actions">
            <TeacherLanguageSwitch />
            <StaffAccount name={teacher.name} locale={teacherLocale}>
              <TeacherLanguageSwitch />
              <Link to="/">{vi?'Trang chủ':useTeacherI18n?'Home':'首頁'}</Link>
              <Link to="/teacher/security">{vi?'Đổi mật khẩu của tôi':useTeacherI18n?'Change my password':'修改我的密碼'}</Link>
              <button type="button" onClick={handleLogout}>{vi?'Đăng xuất':useTeacherI18n?'Sign out':'登出'}</button>
            </StaffAccount>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className={studentNav ? 'header header--student' : authSurface ? 'header header--auth' : 'header'}>
      <div className={`container header-inner header-inner--responsive${sidebarAvailable || studentNav ? ' container--fluid' : ''}`}>
        <div className="header-left">
          {sidebarAvailable ? (
            <button
              type="button"
              className="header-hamburger"
              onClick={toggleSidebar}
              aria-controls="teacher-dashboard-menu"
              aria-expanded={sidebarOpen}
              aria-label={menuLabel}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
          ) : null}
          {platformInfo && hasBothPlatforms(platformInfo) && signedInStudent ? (
            <PlatformSwitch info={platformInfo} locale={studentLocale} />
          ) : (<Link to="/" className="header-logo" aria-label={`${PLATFORM_NAME} · Writing`}>
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-text">
              <strong>{PLATFORM_NAME}</strong>
              <small>Writing</small>
            </span>
          </Link>)}
        </div>
        <div className="header-actions">
          {teacherSurface ? <TeacherLanguageSwitch /> : studentSurface && !studentNav ? <StudentLanguageSwitch variant={authSurface ? 'select' : 'default'} /> : null}
          {studentNav && (
            <button type="button" className="header-hamburger student-nav-toggle" ref={toggleRef}
              aria-label={studentLocale === 'en' ? 'Navigation menu' : '功能選單'}
              aria-expanded={menuOpen} aria-controls="student-navigation" onClick={() => setMenuOpen(open => !open)}>
              <Menu size={22} aria-hidden="true" />
            </button>
          )}
          <nav ref={navRef} id={studentNav ? 'student-navigation' : undefined}
            onClick={menuOpen ? () => setMenuOpen(false) : undefined}>
            <ul className="header-nav">
              <li>
                <Link to="/">{vi?'Trang chủ':navI18n ? tHeader('header.home') : '首頁'}</Link>
              </li>
              {studentNav ? <li><NavLink to="/student/exams">{tStudent('header.myTests')}</NavLink></li> : null}
              {studentNav ? <li><NavLink to="/student/preferences">{studentLocale === 'en' ? 'Feedback language' : '回饋語言'}</NavLink></li> : null}
              {studentNav ? <li><NavLink to="/student/change-password">{tStudent('login.changePassword')}</NavLink></li> : null}
              {teacher || signedInStudent ? (
                <>
                  {teacher && <li><Link to="/teacher/dashboard">{vi?'Khu vực giáo viên':studentSurface ? (navI18n ? 'Switch to staff area' : '切換到教職員區') : (navI18n ? tHeader('header.teacherPortal') : '教職員區')} ({teacher.role === 'admin' ? (vi?'Quản trị viên':navI18n ? 'Admin' : '管理員') : (vi?'Giáo viên':navI18n ? 'Teacher' : '老師')})</Link></li>}
                  <li>{studentNav ? <StudentLanguageSwitch /> : logoutButton}</li>
                </>
              ) : (
                <li>
                  <Link to="/teacher/login">{navI18n ? tHeader('header.teacherLogin') : '管理登入'}</Link>
                </li>
              )}
            </ul>
          </nav>
          {studentNav && logoutButton}
        </div>
      </div>
    </header>
  );
};

export default Header;
