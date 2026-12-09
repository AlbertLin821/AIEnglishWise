import { useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { useMenuPosition } from '../lib/use-menu-position.js';
import { useDismiss } from '../lib/use-dismiss.js';
import { CheckIcon, ChevronDownIcon, GlobeIcon } from './icons.js';

export interface LanguageSwitcherProps {
  locale: Locale;
  languageLabel: string;
  onLocaleChange: (locale: Locale) => void;
  /** 每種語言的完整名稱，以該語言自身書寫。 */
  labels: Record<Locale, string>;
  /** 每種語言的短代碼，顯示在切換器上。 */
  shortLabels: Record<Locale, string>;
  locales: readonly Locale[];
}

export function LanguageSwitcher({
  locale,
  languageLabel,
  onLocaleChange,
  labels,
  shortLabels,
  locales,
}: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const lastOnOpen = useRef(false);
  useEffect(() => {
    if (!open) return;
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('button');
    if (items?.length) items[lastOnOpen.current ? items.length - 1 : 0]?.focus();
  }, [open]);

  useMenuPosition(open, buttonRef, menuRef);
  useDismiss(containerRef, open, () => setOpen(false));

  function select(next: Locale) {
    onLocaleChange(next);
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div ref={containerRef} className="relative"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          event.preventDefault();
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${languageLabel}: ${labels[locale]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => { lastOnOpen.current = false; setOpen(value => !value); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            lastOnOpen.current = event.key === 'ArrowUp';
            setOpen(true);
          }
        }}
        className={cn(
          'inline-flex h-12 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold text-brand',
          'hover:bg-brand-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        )}
      >
        <GlobeIcon size={18} />
        <span>{shortLabels[locale]}</span>
        <ChevronDownIcon size={16} />
      </button>

      {open && (
        <div
          id={menuId}
          ref={menuRef}
          onKeyDown={event => {
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === 'Tab') {
              buttonRef.current?.focus();
              setOpen(false);
              return;
            }
            if (!['Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
              : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            items[next]?.focus();
          }}
          role="menu"
          aria-label={languageLabel}
          className="fixed z-50 w-44 overflow-y-auto overscroll-contain rounded-md border border-line bg-white py-1 shadow-md"
        >
          {locales.map((item) => (
            <button
              key={item}
              type="button"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={item === locale}
              onClick={() => select(item)}
              className={cn(
                'flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm',
                'hover:bg-slate-050 focus-visible:bg-brand-light focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
                item === locale ? 'text-brand' : 'text-ink',
              )}
            >
              <span>{labels[item]}</span>
              {item === locale && <CheckIcon size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
