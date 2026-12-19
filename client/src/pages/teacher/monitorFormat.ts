/**
 * Small formatters shared by the admin monitor pages (AI grading, exam incidents, announcements).
 */

const pad = (value: number) => String(value).padStart(2, '0');

/** A date as staff read it everywhere: YYYY/MM/DD HH:mm, in the browser's time zone. Empty when there is no valid date. */
export function formatStaffDateTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Waiting time in whole minutes, at least one. Empty when the queue has no estimate. */
export function formatWaitMinutes(seconds: number | null | undefined, template: string): string {
  if (seconds === null || seconds === undefined) return '';
  return template.replace('{{minutes}}', String(Math.max(1, Math.ceil(seconds / 60))));
}

/** True when any of the given texts contains the search term (case-insensitive). An empty term matches everything. */
export function matchesTerm(term: string, parts: Array<string | null | undefined>): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return parts.filter(Boolean).join(' ').toLowerCase().includes(needle);
}
