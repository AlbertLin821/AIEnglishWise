import { useRef, useState } from 'react';

import type { Locale } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { useDismiss } from '../lib/use-dismiss.js';
import { CheckIcon, ChevronDownIcon, GlobeIcon } from './icons.js';

export interface LanguageSwitcherProps {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  /** 每種語言的完整名稱，以該語言自身書寫。 */
  labels: Record<Locale, string>;
  /** 每種語言的短代碼，顯示在切換器上。 */
  shortLabels: Record<Locale, string>;
  locales: readonly Locale[];
}

export function LanguageSwitcher({
  locale,
  onLocaleChange,
  labels,
  shortLabels,
  locales,
}: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useDismiss(containerRef, open, () => setOpen(false));

  const summary = locales.map((item) => shortLabels[item]).join(' / ');

  function select(next: Locale) {
    onLocaleChange(next);
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex h-11 items-center gap-2 rounded-md border border-white/25 px-3 text-sm text-white',
          'hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        )}
      >
        <GlobeIcon size={18} />
        <span className="tabular">{summary}</span>
        <ChevronDownIcon size={16} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Language"
          className="absolute right-0 z-50 mt-2 w-44 overflow-hidden rounded-md border border-line bg-white py-1 shadow-md"
        >
          {locales.map((item) => (
            <button
              key={item}
              type="button"
              role="menuitemradio"
              aria-checked={item === locale}
              onClick={() => select(item)}
              className={cn(
                'flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm',
                'hover:bg-slate-050 focus-visible:bg-slate-050 focus-visible:outline-none',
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
