import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Locale } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { LanguageSwitcher } from './LanguageSwitcher.js';
import { Logo } from './Logo.js';
import { CloseIcon, MenuIcon } from './icons.js';

export interface AppShellProps {
  locale: Locale;
  languageLabel: string;
  onLocaleChange: (locale: Locale) => void;
  locales: readonly Locale[];
  localeLabels: Record<Locale, string>;
  localeShortLabels: Record<Locale, string>;
  /** 導覽項目，由 app 端用 router 產生。 */
  nav?: ReactNode;
  sidebar?: boolean;
  platformSwitch?: ReactNode;
  /** 右上角的使用者區。 */
  userArea?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  locale,
  languageLabel,
  onLocaleChange,
  locales,
  localeLabels,
  localeShortLabels,
  nav,
  sidebar,
  platformSwitch,
  userArea,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const openDrawer = () => {
    clearTimeout(closeTimer.current);
    drawer.current?.showModal();
    drawer.current?.getBoundingClientRect();
    setMobileNavOpen(true);
  };
  const closeDrawer = () => {
    clearTimeout(closeTimer.current);
    setMobileNavOpen(false);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) drawer.current?.close();
    else closeTimer.current = setTimeout(() => drawer.current?.close(), 250);
  };
  const labels = locale === 'en' ? { main: sidebar ? 'Management menu' : 'Main navigation', open: 'Open menu', close: 'Close menu', skip: 'Skip to main content' } : locale === 'vi' ? { main: sidebar ? 'Menu quản lý' : 'Điều hướng chính', open: 'Mở menu', close: 'Đóng menu', skip: 'Đến nội dung chính' } : { main: sidebar ? '功能選單' : '主要導覽', open: '開啟選單', close: '關閉選單', skip: '跳至主要內容' };
  useEffect(() => {
    if (sidebar) return;
    const media = window.matchMedia('(min-width: 1280px)');
    const closeOnDesktop = () => { if (media.matches) drawer.current?.close(); };
    media.addEventListener('change', closeOnDesktop);
    return () => media.removeEventListener('change', closeOnDesktop);
  }, [sidebar]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [mobileNavOpen]);

  return (
    <div className={cn("flex min-h-screen flex-col bg-canvas", sidebar && "admin-workspace")}>
      <a href="#speaking-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-50 focus:bg-white focus:p-3 focus:text-ink">{labels.skip}</a>
      <header className="surface-header sticky top-0 z-40 shrink-0">
        <div className="mx-auto flex min-h-18 w-full flex-wrap max-w-none items-center gap-2 px-4 lg:gap-4 lg:px-6">
            <button
              type="button"
              className={cn("inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-brand hover:bg-brand-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand", !sidebar && "xl:hidden")}
              ref={toggleRef}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav"
              onClick={openDrawer}
            >
              {mobileNavOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
              <span className="sr-only">{mobileNavOpen ? labels.close : labels.open}</span>
            </button>
          {platformSwitch ?? <a
            href="/speaking/"
            className="inline-flex h-11 shrink-0 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label="OutWise AI · Speaking"
          >
            <Logo />
          </a>}

          {!sidebar && <nav aria-label={labels.main} className="hidden min-w-0 flex-1 items-center gap-1 xl:flex">
            {nav}
          </nav>}

          <div className={cn("ml-auto flex items-center gap-2", sidebar && "admin-header-actions")}>
            <div className={sidebar ? "block" : "hidden sm:block"}>
              <LanguageSwitcher
                locale={locale}
                languageLabel={languageLabel}
                onLocaleChange={onLocaleChange}
                labels={localeLabels}
                shortLabels={localeShortLabels}
                locales={locales}
              />
            </div>
            {userArea}

          </div>
        </div>

        <dialog ref={drawer} id="mobile-nav" aria-label={labels.main}
          className={cn("speaking-nav-drawer fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-[min(280px,86vw)] overflow-y-auto border-r border-line bg-white p-4 text-ink", mobileNavOpen && "is-open")}
          onCancel={event => { event.preventDefault(); closeDrawer(); }}
          onClick={event => {
            if (event.target !== event.currentTarget) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (event.clientX > bounds.right || event.clientX < bounds.left) closeDrawer();
          }}
          onClose={() => { setMobileNavOpen(false); if (toggleRef.current?.getClientRects().length) toggleRef.current.focus(); }}>
          <div className="flex items-center justify-between border-b border-line pb-2">
            <strong>{labels.main}</strong>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-md" aria-label={labels.close} onClick={closeDrawer}><CloseIcon size={20} /></button>
          </div>
            <nav
              aria-label={labels.main}
              className="flex flex-col px-2 py-2"
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a')) closeDrawer();
              }}
            >
              {nav}
            </nav>
            <div className={sidebar ? "hidden" : "px-2 pb-3 sm:hidden"}>
              <LanguageSwitcher
                locale={locale}
                languageLabel={languageLabel}
                onLocaleChange={onLocaleChange}
                labels={localeLabels}
                shortLabels={localeShortLabels}
                locales={locales}
              />
            </div>
        </dialog>
      </header>

      <main id="speaking-main" tabIndex={-1} className={cn('mx-auto min-w-0 w-full flex-1 px-4 py-6 lg:px-6', sidebar ? 'max-w-[1168px]' : 'max-w-[1400px]')}>
        {children}
      </main>
    </div>
  );
}
