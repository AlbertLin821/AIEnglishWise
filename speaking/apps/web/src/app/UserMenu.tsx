import { useEffect, useId, useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LogOutIcon, SettingsIcon, useDismiss, useMenuPosition } from '@speakingwise/ui';

import { useSession } from '../lib/session';

/** The same 16px line icon style as SettingsIcon and LogOutIcon, so the three items line up. */
function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

/* Students use this menu on tablets too: every item keeps a 44px target at any width. */
const TOUCH = { minHeight: 44 };

export function UserMenu() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const signOut = useSession((state) => state.signOut);

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const initialFocus = useRef<'first' | 'last'>('first');

  useMenuPosition(open, buttonRef, menuRef);
  useDismiss(containerRef, open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (items?.length) items[initialFocus.current === 'last' ? items.length - 1 : 0]?.focus();
  }, [open]);

  if (!user) return null;

  const initial = user.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div ref={containerRef} className="relative" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
    }}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => { initialFocus.current = 'first'; setOpen((value) => !value); }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            initialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
            if (open) {
              const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
              items?.[initialFocus.current === 'last' ? items.length - 1 : 0]?.focus();
            } else setOpen(true);
          }
        }}
        className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <span aria-hidden="true">{initial}</span>
        <span className="sr-only">{user.name}</span>
      </button>

      {open && (
        <div aria-hidden="true" className="fixed inset-0 z-40 bg-ink/15"
          onPointerDown={(event) => {
            event.preventDefault();
            setOpen(false);
            buttonRef.current?.focus();
          }} />
      )}
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={user.name}
          onKeyDown={(event) => {
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
            const index = items.indexOf(document.activeElement as HTMLElement);
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
              event.preventDefault();
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              buttonRef.current?.focus();
            } else if (event.key === 'Tab') {
              setOpen(false);
              buttonRef.current?.focus();
            }
          }}
          className="staff-menu fixed z-50 w-60 overflow-y-auto overscroll-contain"
        >
          <div className="flex items-center gap-3 px-2.5 py-2">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-light text-sm font-semibold text-brand">
              {initial}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">{user.name}</span>
              <span className="block truncate text-xs text-ink-soft">{user.email}</span>
            </span>
          </div>
          <hr className="staff-menu__sep" />

          <Link
            to="/settings"
            role="menuitem"
            tabIndex={-1}
            onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
            className="staff-menu__item" style={TOUCH}
          >
            <SettingsIcon size={16} />
            {t('nav.settings')}
          </Link>

          <Link to="/account-security" role="menuitem" tabIndex={-1}
            onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
            className="staff-menu__item" style={TOUCH}>
            <LockIcon />
            {t('security.title')}
          </Link>
          <hr className="staff-menu__sep" />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false);
              buttonRef.current?.focus();
              void signOut();
            }}
            className="staff-menu__item" style={TOUCH}
          >
            <LogOutIcon size={16} />
            {t('auth.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
