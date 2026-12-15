import React from 'react';
import { StaffAccount } from '../../../speaking/packages/ui/src/components/StaffWorkspace';
import { PlatformButton } from '../../../speaking/packages/ui/src/components/PlatformNavigation';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useSidebar } from './SidebarContext';
import StudentLanguageSwitch from './StudentLanguageSwitch';
import TeacherLanguageSwitch from './TeacherLanguageSwitch';
import { PLATFORM_NAME } from '../brand';
import api from '../api';

const Header: React.FC = () => {
  const navigate = useNavigate();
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

  const handleLogout = async () => {
    if (teacher?.role === 'admin' && localStorage.getItem('outwise-admin-linked')) {
      await fetch('/speaking/api/auth/logout', { method: 'POST' }).catch(() => undefined);
      localStorage.removeItem('outwise-admin-linked');
    }
    try { await api.post('/auth/logout'); } catch { /* Local credentials are removed even after a lost logout response. */ }
    if (studentSurface && localStorage.getItem('studentToken')) {
      localStorage.removeItem('studentToken'); localStorage.removeItem('student'); navigate('/student/login');
    } else {
      localStorage.removeItem('token'); localStorage.removeItem('teacher'); navigate('/teacher/login');
    }
  };

  // Signed-in students outside a running exam or practice get the full student menu.
  const studentNav = !authSurface && studentSurface && !!localStorage.getItem('studentToken') && !location.pathname.startsWith('/student/exam/') && !location.pathname.startsWith('/student/practice/');
  const menuLabel = useTeacherI18n ? tTeacher('nav.menu') : '功能選單';

  return (
    <header className="header">
      <div className={`container header-inner header-inner--responsive${sidebarAvailable ? ' container--fluid' : ''}`}>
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
          {teacherSurface && teacher?.role === 'admin' ? (
            <div className="platform-switch" role="group" aria-label="Switch platform">
              <button type="button" aria-pressed="true">Writing</button>
              <PlatformButton destination="Speaking" locale={teacherLocale} getToken={() => localStorage.getItem('token')} />
            </div>
          ) : (<Link to="/" className="header-logo" aria-label={`${PLATFORM_NAME} · Writing`}>
            <span>
              <strong>Writing</strong>
            </span>
          </Link>)}
        </div>
        {teacherSurface && teacher ? <StaffAccount name={teacher.name} locale={teacherLocale}>
          <TeacherLanguageSwitch/>
          <Link to="/">{vi?'Trang chủ':useTeacherI18n?'Home':'首頁'}</Link>
          <Link to="/teacher/security">{vi?'Đổi mật khẩu của tôi':useTeacherI18n?'Change my password':'修改我的密碼'}</Link>
          <button type="button" onClick={handleLogout}>{vi?'Đăng xuất':useTeacherI18n?'Sign out':'登出'}</button>
        </StaffAccount> : <div className="header-actions">
          {teacherSurface ? <TeacherLanguageSwitch /> : studentSurface ? <StudentLanguageSwitch /> : null}
          <nav>
            <ul className="header-nav">
              <li>
                <Link to="/">{vi?'Trang chủ':navI18n ? tHeader('header.home') : '首頁'}</Link>
              </li>
              {studentNav ? <li><NavLink to="/student/exams">{tStudent('header.myTests')}</NavLink></li> : null}
              {studentNav ? <li><NavLink to="/student/preferences">{studentLocale === 'en' ? 'Feedback language' : '回饋語言'}</NavLink></li> : null}
              {studentNav ? <li><NavLink to="/student/change-password">{tStudent('login.changePassword')}</NavLink></li> : null}
              {teacher || !authSurface && studentSurface && localStorage.getItem('studentToken') ? (
                <>
                  {teacher && <li><Link to="/teacher/dashboard">{vi?'Khu vực giáo viên':studentSurface ? (navI18n ? 'Switch to staff area' : '切換到教職員區') : (navI18n ? tHeader('header.teacherPortal') : '教職員區')} ({teacher.role === 'admin' ? (vi?'Quản trị viên':navI18n ? 'Admin' : '管理員') : (vi?'Giáo viên':navI18n ? 'Teacher' : '老師')})</Link></li>}
                  <li><button onClick={handleLogout} className="btn btn-sm btn-secondary header-logout">{vi?'Đăng xuất':navI18n ? tHeader('header.logout') : '登出'}</button></li>
                </>
              ) : (
                <li>
                  <Link to="/teacher/login">{navI18n ? tHeader('header.teacherLogin') : '管理登入'}</Link>
                </li>
              )}
            </ul>
          </nav>
        </div>}
      </div>
    </header>
  );
};

export default Header;
