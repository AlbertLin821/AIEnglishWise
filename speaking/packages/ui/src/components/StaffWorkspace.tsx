import { useEffect, useRef, useState, type ReactNode } from 'react';
import { staffNavigation, type StaffPlatform } from '../staff-navigation.js';

type NavigationProps = {
  locale: string;
  role: string;
  platform: StaffPlatform;
  current: string;
  tabs?: boolean;
  link: (key: string, label: ReactNode, active: boolean) => ReactNode;
};
const paths: Record<string, string> = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  classes:
    'M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2 M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3 3 0 0 1 0 6 M18 13q4 1 4 6',
  exams: 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3',
  results: 'M3 3v18h18 M8 16v-6 M13 16V5 M18 16v-3',
  platform: 'M3 6h8 M16 6h5 M3 12h2 M10 12h11 M3 18h11 M19 18h2 M11 4h5v4h-5z M5 10h5v4H5z M14 16h5v4h-5z',
  monitor: 'M2 12h5l3-8 4 16 3-8h5',
};
export function StaffWorkspace({ locale, role, platform, current, tabs, link }: NavigationProps) {
  const groups = staffNavigation(locale, role, platform);
  const active = groups.find((g) => g.items.some((i) => i.key === current));
  if (tabs)
    return !active || active.items.length === 1 ? null : (
      <nav aria-label={active.title} className="staff-tabs">
        {active.items.map((i) => link(i.key, i.label, current === i.key))}
      </nav>
    );
  return (
    <div className="staff-groups">
      {groups.map((g) =>
        link(
          g.items[0]!.key,
          <>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={paths[g.key]} />
            </svg>
            {g.title}
          </>,
          active === g,
        ),
      )}
    </div>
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
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="12" cy="7" r="4" />
          <path d="M4 21v-2a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v2" />
        </svg>
        <span>{name || title}</span>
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
export function StaffLookup({ locale, search }: { locale: string; search: (value: string) => void }) {
  const [value, setValue] = useState('');
  const label = locale === 'en' ? 'Find a student' : locale === 'vi' ? 'Tìm học sinh' : '搜尋學生';
  return (
    <form
      className="staff-lookup"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        search(value.trim());
      }}
    >
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit">{label}</button>
    </form>
  );
}
