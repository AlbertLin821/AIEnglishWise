import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

const edge = 8;
const gap = 4;

/**
 * The "⋯" menu of a row on the teaching pages, and the same menu behind a text button (匯出).
 * The panel is a popover, so it is drawn above tables and sticky bars and the browser closes it on
 * Esc or a click outside. Children are the items: a button or a link with role="menuitem" and the
 * class staff-menu__item (staff-menu__item--danger for a destructive one, last in the list).
 */
export function TeachingMenu({ label, text, disabled, children }: {
  /** Accessible name of the trigger, for example "口語表達與討論 的操作". */
  label: string;
  /** Visible text: the trigger is then a button with a chevron instead of "⋯". */
  text?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const items = () =>
    Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])
      .filter((item) => item.getClientRects().length > 0);

  useEffect(() => {
    const menu = panel.current;
    const button = trigger.current;
    if (!menu || !button) return;
    // Right edge of the menu under the right edge of the trigger; above it when there is no room below.
    // The menu can only be measured once it is shown, so it is shown hidden, placed, then revealed.
    const place = () => {
      const rect = button.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - gap - edge;
      const above = rect.top - gap - edge;
      menu.style.maxHeight = '';
      const height = menu.offsetHeight;
      const flip = height > below && above > below;
      const room = Math.max(120, flip ? above : below);
      menu.style.left = `${Math.max(edge, rect.right - menu.offsetWidth)}px`;
      menu.style.top = flip ? `${Math.max(edge, rect.top - gap - Math.min(height, room))}px` : `${rect.bottom + gap}px`;
      menu.style.maxHeight = `${room}px`;
    };
    const before = (event: Event) => {
      if ((event as ToggleEvent).newState === 'open') menu.style.visibility = 'hidden';
    };
    const after = (event: Event) => {
      const shown = (event as ToggleEvent).newState === 'open';
      setOpen(shown);
      if (!shown) return;
      place();
      menu.style.visibility = '';
      items()[0]?.focus({ preventScroll: true });
    };
    const close = () => {
      if (menu.matches(':popover-open')) menu.hidePopover();
    };
    menu.addEventListener('beforetoggle', before);
    menu.addEventListener('toggle', after);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, { passive: true });
    return () => {
      menu.removeEventListener('beforetoggle', before);
      menu.removeEventListener('toggle', after);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close);
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'ArrowDown' ? (at + 1) % list.length
        : event.key === 'ArrowUp' ? (at - 1 + list.length) % list.length
          : event.key === 'Home' ? 0
            : event.key === 'End' ? list.length - 1
              : -1;
    if (next >= 0) {
      event.preventDefault();
      list[next]?.focus();
    } else if (event.key === 'Tab') {
      panel.current?.hidePopover();
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={text ? 'staff-btn teaching-menu__button' : 'staff-menu-trigger'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={text ? undefined : label}
        disabled={disabled}
        popoverTarget={id}
      >
        {text ? (
          <>
            {text}
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
            </svg>
          </>
        ) : (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="13" cy="8" r="1.5" />
          </svg>
        )}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="staff-menu teaching-menu"
        onKeyDown={onKeyDown}
        onClick={(event) => {
          if ((event.target as Element).closest('[role="menuitem"]')) event.currentTarget.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}
