import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Picks the wording for the interface language. */
export const pick = (locale: string | undefined, zh: string, en: string, vi: string) =>
  locale?.startsWith('vi') ? vi : locale?.startsWith('en') ? en : zh;

const taipei = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The one date format of the staff screens: YYYY/MM/DD HH:mm, Taipei time. */
export function staffDateTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const part: Record<string, string> = {};
  for (const item of taipei.formatToParts(date)) part[item.type] = item.value;
  return `${part.year}/${part.month}/${part.day} ${part.hour}:${part.minute}`;
}

/**
 * Buttons that belong at the right of the page header. The header (the h1 row) is rendered by the
 * page that hosts these sections, so the buttons are moved into it once it is on screen. Without a
 * header to move into (a test, another host) they stay where they are written, right-aligned.
 * `only` names the one section whose header may take them: the same component can also be shown
 * inside a page that has header buttons of its own.
 */
export function StaffHeaderActions({ children, only }: { children: ReactNode; only?: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const section = marker.current?.closest<HTMLElement>('[data-teaching-section]');
    const heading = section && (!only || section.dataset.teachingSection === only)
      ? section.querySelector<HTMLElement>('.staff-heading')
      : null;
    if (!heading) return;
    const element = document.createElement('div');
    element.className = 'staff-heading__actions';
    heading.appendChild(element);
    setSlot(element);
    return () => {
      element.remove();
      setSlot(null);
    };
  }, [only]);
  return (
    <>
      <span ref={marker} hidden />
      {slot ? createPortal(children, slot) : <div className="sr-actions-fallback">{children}</div>}
    </>
  );
}
