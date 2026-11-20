import { useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LogOutIcon, SettingsIcon, cn, useDismiss } from '@speakingwise/ui';

import { useSession } from '../lib/session';

export function UserMenu() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const signOut = useSession((state) => state.signOut);

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useDismiss(containerRef, open, () => setOpen(false));

  if (!user) return null;

  const initial = user.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true">{initial}</span>
        <span className="sr-only">{user.name}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={user.name}
          className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-md border border-line bg-white shadow-md"
        >
          <div className="flex items-center gap-3 border-b border-line px-3 py-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-light text-sm font-semibold text-brand">
              {initial}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{user.name}</span>
              <span className="block truncate text-xs text-ink-soft">{user.email}</span>
            </span>
          </div>

          <Link
            to="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn(
              'flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm text-ink',
              'hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-none',
            )}
          >
            <SettingsIcon size={16} />
            {t('nav.settings')}
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
            className={cn(
              'flex w-full items-center gap-2.5 border-t border-line px-3 py-2.5 text-left text-sm text-ink',
              'hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-none',
            )}
          >
            <LogOutIcon size={16} />
            {t('auth.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
