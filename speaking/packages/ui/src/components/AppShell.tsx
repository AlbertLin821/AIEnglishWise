import { useRef, useState, type ReactNode } from 'react';

import type { Locale } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { useDismiss } from '../lib/use-dismiss.js';
import { LanguageSwitcher } from './LanguageSwitcher.js';
import { Logo } from './Logo.js';
import { CloseIcon, MenuIcon } from './icons.js';

export interface AppShellProps {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  locales: readonly Locale[];
  localeLabels: Record<Locale, string>;
  localeShortLabels: Record<Locale, string>;
  /** 導覽項目，由 app 端用 router 產生。 */
  nav?: ReactNode;
  /** 右上角的使用者區。 */
  userArea?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  locale,
  onLocaleChange,
  locales,
  localeLabels,
  localeShortLabels,
  nav,
  userArea,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const labels = locale === 'en' ? { main: 'Main navigation', open: 'Open menu', close: 'Close menu', skip: 'Skip to main content' } : locale === 'vi' ? { main: 'Điều hướng chính', open: 'Mở menu', close: 'Đóng menu', skip: 'Đến nội dung chính' } : { main: '主要導覽', open: '開啟選單', close: '關閉選單', skip: '跳至主要內容' };
  useDismiss(headerRef, mobileNavOpen, () => setMobileNavOpen(false));

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a href="#speaking-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-50 focus:bg-white focus:p-3 focus:text-ink">{labels.skip}</a>
      <header ref={headerRef} className="surface-header sticky top-0 z-40 shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-4 px-4 lg:px-6">
          <a
            href="/speaking/"
            className="inline-flex h-11 shrink-0 items-center rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label="OutWise AI · Speaking"
          >
            <Logo />
          </a>

          <nav aria-label={labels.main} className="hidden min-w-0 flex-1 items-center gap-1 xl:flex">
            {nav}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden sm:block">
              <LanguageSwitcher
                locale={locale}
                onLocaleChange={onLocaleChange}
                labels={localeLabels}
                shortLabels={localeShortLabels}
                locales={locales}
              />
            </div>
            {userArea}
            <button
              type="button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/10 xl:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav"
              onClick={() => setMobileNavOpen((value) => !value)}
            >
              {mobileNavOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
              <span className="sr-only">{mobileNavOpen ? labels.close : labels.open}</span>
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div
            id="mobile-nav"
            className="absolute inset-x-0 top-full max-h-[calc(100dvh-56px)] overflow-y-auto border-t border-white/10 bg-header xl:hidden"
          >
            <nav
              aria-label={labels.main}
              className="flex flex-col px-2 py-2"
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a')) setMobileNavOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setMobileNavOpen(false);
                  event.currentTarget
                    .closest('header')
                    ?.querySelector<HTMLButtonElement>('[aria-controls="mobile-nav"]')
                    ?.focus();
                }
              }}
            >
              {nav}
            </nav>
            <div className="px-2 pb-3 sm:hidden">
              <LanguageSwitcher
                locale={locale}
                onLocaleChange={onLocaleChange}
                labels={localeLabels}
                shortLabels={localeShortLabels}
                locales={locales}
              />
            </div>
          </div>
        )}
      </header>

      <main id="speaking-main" tabIndex={-1} className={cn('mx-auto min-w-0 w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-6')}>
        {children}
      </main>
    </div>
  );
}
