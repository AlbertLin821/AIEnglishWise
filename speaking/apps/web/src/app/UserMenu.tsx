import { useEffect, useId, useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LogOutIcon, SettingsIcon, cn, useDismiss, useMenuPosition } from '@speakingwise/ui';

import { useSession } from '../lib/session';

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
          className="fixed z-50 w-60 overflow-y-auto overscroll-contain rounded-md border border-line bg-white shadow-md"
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
            tabIndex={-1}
            onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
            className={cn(
              'flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm text-ink',
              'min-h-12 hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
            )}
          >
            <SettingsIcon size={16} />
            {t('nav.settings')}
          </Link>

          <Link to="/account-security" role="menuitem" tabIndex={-1}
            onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
            className="flex min-h-12 w-full items-center px-3 py-2.5 text-left text-sm text-ink hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand">
            {t('security.title')}
          </Link>

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false);
              buttonRef.current?.focus();
              void signOut();
            }}
            className={cn(
              'flex w-full items-center gap-2.5 border-t border-line px-3 py-2.5 text-left text-sm text-ink',
              'min-h-12 hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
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
