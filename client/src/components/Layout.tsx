import React from 'react';
import Header from './Header';

interface LayoutProps {
  children: React.ReactNode;
  /** When true, the content container spans the full viewport width. */
  fluid?: boolean;
  /** Optional page-specific content rendered in a semantic footer. */
  footer?: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children, fluid = false, footer }) => {
  return (
    <div className="page">
      <a href="#main-content" className="skip-link">跳至主要內容</a>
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
