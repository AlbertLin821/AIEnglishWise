import React from 'react';
import Header from './Header';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useLocation } from 'react-router-dom';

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
  return (
    <div className="page">
      <a href="#main-content" className="skip-link">{locale === 'en' ? 'Skip to main content' : '跳至主要內容'}</a>
      <Header />
      <main id="main-content" className="content">
        <div className={`container${fluid ? ' container--fluid' : ''}`}>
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
