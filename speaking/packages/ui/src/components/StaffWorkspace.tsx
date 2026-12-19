import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { staffNavigation, type StaffPlatform } from '../staff-navigation.js';

/*
 * The staff shell pieces both applications render: the two-level sidebar list, the brand wordmark and the
 * account menu. Writing has no Tailwind, so everything here uses plain classes styled in staff-shell.css.
 */

type NavigationProps = {
  locale: string;
  role: string;
  platform: StaffPlatform;
  /** Route key of the page on screen. Keys that are not menu destinations light up the row in `staffRowFor`. */
  current: string;
  /** @deprecated The in-content tab strip is gone: the sidebar lists every destination. Renders nothing. */
  tabs?: boolean;
  link: (key: string, label: ReactNode, active: boolean) => ReactNode;
};

/**
 * Pages that are not menu destinations themselves, and the sidebar row each one lights up.
 * A page with no entry here falls back to the first row, so every staff page has exactly one active row.
 * Add a line when you add a staff route that is not in staff-navigation.ts.
 */
export const staffRowFor: Record<string, string> = {
  dashboard: 'overview',
  security: 'overview',
  settings: 'overview',
  'account-security': 'overview',
  adaptive: 'exams',
  result: 'results',
  students: 'classes',
  credits: 'classes',
  'password-requests': 'classes',
  accounts: 'classes',
  roles: 'classes',
  teachers: 'classes',
};

type Groups = ReturnType<typeof staffNavigation>;

/** The key of the one sidebar row to light up for `current`. */
export function staffActiveKey(groups: Groups, current: string): string {
  const keys = groups.flatMap((group) => group.items.map((item) => item.key));
  if (keys.includes(current)) return current;
  const parent = staffRowFor[current];
  if (parent && keys.includes(parent)) return parent;
  return keys[0] ?? current;
}

/** The sidebar label of `key`, when it is a menu destination. Used for the browser tab title. */
export function staffLabel(groups: Groups, key: string): string | undefined {
  for (const group of groups) for (const item of group.items) if (item.key === key) return item.label;
  return undefined;
}

const paths: Record<string, string> = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  classes:
    'M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2 M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3 3 0 0 1 0 6 M18 13q4 1 4 6',
  exams: 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3',
  results: 'M3 3v18h18 M8 16v-6 M13 16V5 M18 16v-3',
  platform: 'M3 6h8 M16 6h5 M3 12h2 M10 12h11 M3 18h11 M19 18h2 M11 4h5v4h-5z M5 10h5v4H5z M14 16h5v4h-5z',
  monitor: 'M2 12h5l3-8 4 16 3-8h5',
};

function GroupIcon({ name }: { name: string }) {
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

/**
 * The two-level staff menu. A group with one destination is a single row with its icon; a group with
 * several shows its name as a heading (not a link) and each destination as a row under it.
 */
export function StaffWorkspace({ locale, role, platform, current, tabs, link }: NavigationProps) {
  const id = useId();
  if (tabs) return null;
  const groups = staffNavigation(locale, role, platform);
  const active = staffActiveKey(groups, current);
  return (
    <div className="staff-groups">
      {groups.map((group) => {
        const only = group.items.length === 1 ? group.items[0] : undefined;
        if (only)
          return link(
            only.key,
            <>
              <GroupIcon name={group.key} />
              <span>{group.title}</span>
            </>,
            active === only.key,
          );
        const heading = `${id}-${group.key}`;
        return (
          <div key={group.key} className="staff-groups__group" role="group" aria-labelledby={heading}>
            <p className="staff-groups__heading" id={heading}>
              {group.title}
            </p>
            {group.items.map((item) => link(item.key, <span>{item.label}</span>, active === item.key))}
          </div>
        );
      })}
    </div>
  );
}

/** Brand wordmark for the dark top bar. Wrap it in the app's own link with `className="staff-brand"`. */
export function StaffBrand() {
  return (
    <>
      <span className="staff-brand__mark" aria-hidden="true" />
      <span className="staff-brand__name">AIEnglishWise</span>
    </>
  );
}

export function StaffAccount({ name, locale, children }: { name: string; locale: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = locale === 'vi' ? 'Tài khoản của tôi' : locale === 'en' ? 'My account' : '我的帳號';
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="staff-account" ref={ref}>
      <button ref={trigger} type="button" aria-expanded={open} aria-label={title} onClick={() => setOpen(!open)}>
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-1a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v1" />
        </svg>
        <span>{name || title}</span>
        <svg
          className="staff-account__caret"
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          className="staff-account-panel"
          onClick={(e) => {
            if ((e.target as Element).closest('a,button')) setOpen(false);
          }}
        >
          <strong>{name || title}</strong>
          {children}
        </div>
      )}
    </div>
  );
}
