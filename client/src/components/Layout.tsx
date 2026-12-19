import React, { useEffect } from 'react';
import { useModalDialogs } from '../hooks/useModalDialogs';
import Header from './Header';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useLocation } from 'react-router-dom';
import { useAccountPlatforms } from './useAccountPlatforms';
import { isWritingReadOnly } from '../readOnlyAccess';
import { ReadOnlyBanner } from '../readOnly';
import { staffNavigation } from '../../../speaking/packages/ui/src/staff-navigation';
import { staffLabel } from '../../../speaking/packages/ui/src/components/StaffWorkspace';
import { getTeacherRole } from '../utils/teacherRole';

interface LayoutProps {
  children: React.ReactNode;
  /** When true, the content container spans the full viewport width. */
  fluid?: boolean;
  /** Optional page-specific content rendered in a semantic footer. */
  footer?: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children, fluid = false, footer }) => {
  const student = useStudentLocale();
  const teacher = useTeacherLocale();
  const { pathname } = useLocation();
  const locale = pathname.startsWith('/teacher') ? teacher.locale : student.locale;
  const readOnly = isWritingReadOnly(useAccountPlatforms());
  useModalDialogs();
  useEffect(() => {
    const names: Record<string, [string, string]> = {
      login: ['登入', 'Sign in'], 'forgot-password': ['忘記密碼', 'Password help'], 'reset-password': ['重設密碼', 'Reset password'],
      'change-password': ['修改密碼', 'Change password'], preferences: ['回饋語言', 'Feedback language'],
      exams: ['考卷與任務', 'Assessments'], classes: ['班級管理', 'Classes'], students: ['學生管理', 'Students'],
      questions: ['題目管理', 'Questions'], results: ['學生成績', 'Results'], result: ['作答結果', 'Response results'],
      overview: ['工作台', 'Dashboard'], dashboard: ['工作台', 'Dashboard'], security: ['帳號安全', 'Account security'],
      credits: ['班級點數', 'Class credits'], teachers: ['帳號管理', 'Accounts'], 'password-requests': ['密碼重設申請', 'Password requests'],
      cheat: ['考場異常', 'Exam incidents'], 'ai-queue': ['AI 批改進度', 'Grading progress'], system: ['系統管理', 'System settings'],
      exam: ['測驗作答', 'Assessment'], practice: ['寫作練習', 'Writing practice'],
      adaptive: ['適性練習', 'Adaptive practice'],
      outcomes: ['學習成果', 'Learning outcomes'],
      corpus: ['語料庫', 'Corpus'],
    };
    const key = pathname.split('/')[2] ?? 'overview';
    // A staff page that is a menu destination takes its browser title from the sidebar label,
    // so the tab, the sidebar row and the page heading say the same thing.
    const menuLabel = pathname.startsWith('/teacher/')
      ? staffLabel(staffNavigation(teacher.interfaceLocale, getTeacherRole(), 'writing'), key === 'dashboard' ? 'overview' : key)
      : undefined;
    const name = names[key] ?? ['找不到頁面', 'Page not found'];
    document.title = `${menuLabel ?? name[locale === 'en' ? 1 : 0]} | AIEnglishWise Writing`;
  }, [pathname, locale, teacher.interfaceLocale]);
  return (
    <div className={`page${fluid ? ' admin-workspace' : ''}`}>
      <a href={fluid && pathname.startsWith('/teacher/') ? '#teacher-main' : '#main-content'} className="skip-link">{locale === 'en' ? 'Skip to main content' : '跳至主要內容'}</a>
      <Header />
      <main id="main-content" className="content">
        <div className={`container${fluid ? ' container--fluid' : ''}`}>
          <ReadOnlyBanner readOnly={readOnly} locale={locale} />
          {children}
        </div>
      </main>
      {footer ? (
        <footer className="site-footer">
          <div className="container">{footer}</div>
        </footer>
      ) : null}
    </div>
  );
};

export default Layout;
