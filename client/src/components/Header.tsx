import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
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
  const { locale: teacherLocale, t: tTeacher } = useTeacherLocale();
  const { available: sidebarAvailable, open: sidebarOpen, toggle: toggleSidebar } = useSidebar();
  const teacherData = localStorage.getItem('teacher');
  let teacher = null;
  try { teacher = teacherData ? JSON.parse(teacherData) : null; } catch { /* Invalid saved session is treated as signed out. */ }
  const authSurface = /\/(?:login|forgot-password|reset-password)$/.test(location.pathname);
  if (authSurface) teacher = null;

  const studentSurface = location.pathname === '/' || location.pathname === '/writing' || location.pathname.startsWith('/student');
  const teacherSurface = location.pathname.startsWith('/teacher');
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
              <button type="button" aria-pressed="false" onClick={() => window.location.assign('/speaking/switch/speaking')}>Speaking</button>
            </div>
          ) : (<Link to="/" className="header-logo" aria-label={`${PLATFORM_NAME} · Writing`}>
            <span>
              <strong>Writing</strong>
            </span>
          </Link>)}
        </div>
        <div className="header-actions">
          {teacherSurface ? <TeacherLanguageSwitch /> : studentSurface ? <StudentLanguageSwitch /> : null}
          <nav>
            <ul className="header-nav">
              <li>
                <Link to="/">{navI18n ? tHeader('header.home') : '首頁'}</Link>
              </li>
              {!authSurface && studentSurface && localStorage.getItem('studentToken') && !location.pathname.startsWith('/student/exam/') && !location.pathname.startsWith('/student/practice/') ? <li><Link to="/student/change-password">{tStudent('login.changePassword')}</Link></li> : null}
              {!authSurface && studentSurface && localStorage.getItem('studentToken') && !location.pathname.startsWith('/student/exam/') && !location.pathname.startsWith('/student/practice/') ? <li><Link to="/student/preferences">{studentLocale === 'en' ? 'Feedback language' : '回饋語言'}</Link></li> : null}
              {teacher || !authSurface && studentSurface && localStorage.getItem('studentToken') ? (
                <>
                  {teacher && <li><Link to="/teacher/dashboard">{studentSurface ? (navI18n ? 'Switch to staff area' : '切換到教職員區') : (navI18n ? tHeader('header.teacherPortal') : '教職員區')} ({teacher.role === 'admin' ? (navI18n ? 'Admin' : '管理員') : (navI18n ? 'Teacher' : '老師')})</Link></li>}
                  <li><button onClick={handleLogout} className="btn btn-sm btn-secondary">{navI18n ? tHeader('header.logout') : '登出'}</button></li>
                </>
              ) : (
                <li>
                  <Link to="/teacher/login">{navI18n ? tHeader('header.teacherLogin') : '管理登入'}</Link>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
};

export default Header;
