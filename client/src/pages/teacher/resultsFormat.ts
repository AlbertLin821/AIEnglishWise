/*
 * Small pure helpers shared by the results list (ResultsView) and the review page of one answer
 * (StudentResultDetail): the staff date format, the single status of a result row, and the order
 * of the list that the review page walks with "previous / next student".
 */

/** `YYYY/MM/DD HH:mm` in Taiwan time (UTC+8, no daylight saving), or '' when there is no valid time. */
export function staffDateTime(raw: string | null | undefined): string {
  if (!raw) return '';
  const time = Date.parse(raw);
  if (!Number.isFinite(time)) return '';
  const iso = new Date(time + 8 * 3600000).toISOString();
  return `${iso.slice(0, 4)}/${iso.slice(5, 7)}/${iso.slice(8, 10)} ${iso.slice(11, 16)}`;
}

/** When a result row was answered: the submission, else the start, else the exam start. */
export function resultMoment(record: {
  submittedAt?: string | null;
  startedAt?: string | null;
  exam?: { startTime?: string | null } | null;
}): string {
  return staffDateTime(record.submittedAt || record.startedAt || record.exam?.startTime);
}

export type ResultTone = 'success' | 'warn' | 'danger' | 'info' | 'neutral';
export type ResultStatusKind =
  | 'practiceReview'
  | 'review'
  | 'retest'
  | 'aiIncomplete'
  | 'cancelled'
  | 'absent'
  | 'blank'
  | 'violation'
  | 'queued'
  | 'grading'
  | 'graded'
  | 'inProgress'
  | 'pending';

type StatusRow = {
  status?: string | null;
  resultFlag?: string | null;
  hasPendingReview?: boolean;
  hasAiQueued?: boolean;
  hasAiGrading?: boolean;
  eflTrails?: unknown[] | null;
  exam?: { kind?: string | null } | null;
  answers?: { aiModel?: string | null; aiScore?: unknown }[] | null;
};

/** The one status a result row shows. The order is the order of urgency for the teacher. */
export function resultStatus(row: StatusRow): { kind: ResultStatusKind; tone: ResultTone } {
  if (row.exam?.kind === 'practice' && row.eflTrails?.length) return { kind: 'practiceReview', tone: 'warn' };
  const held = row.answers?.find((answer) => answer.aiModel === 'efl-v2:review' || answer.aiModel === 'efl-v2:retest');
  if (held) return { kind: held.aiModel === 'efl-v2:retest' ? 'retest' : 'review', tone: 'warn' };
  if (row.hasPendingReview) return { kind: 'aiIncomplete', tone: 'warn' };
  if (row.status === 'cancelled') return { kind: 'cancelled', tone: 'neutral' };
  if (row.resultFlag === 'absent') return { kind: 'absent', tone: 'warn' };
  if (row.resultFlag === 'blank') return { kind: 'blank', tone: 'neutral' };
  if (row.resultFlag === 'violation') return { kind: 'violation', tone: 'danger' };
  if (row.hasAiQueued) return { kind: 'queued', tone: 'neutral' };
  if (row.hasAiGrading) return { kind: 'grading', tone: 'info' };
  if (row.status === 'graded') return { kind: 'graded', tone: 'success' };
  if (row.status === 'submitted' && (row.answers ?? []).some((answer) => answer.aiScore === null || answer.aiScore === undefined)) {
    return { kind: 'queued', tone: 'neutral' };
  }
  if (row.status === 'in_progress') return { kind: 'inProgress', tone: 'neutral' };
  return { kind: 'pending', tone: 'warn' };
}

/** True when the row waits for a teacher: the row action then reads 覆核 instead of 查看. */
export function resultNeedsReview(row: StatusRow & { reviewStatus?: string | null }): boolean {
  const { kind } = resultStatus(row);
  return kind === 'practiceReview' || kind === 'review' || kind === 'aiIncomplete' || row.reviewStatus === 'open';
}

/* ---------- The list order, for "previous / next student" on the review page ---------- */

export type ResultStop = { session: number; student: number; exam: number; name: string };

const ORDER_KEY = 'aew-results:order';
const RETURN_KEY = 'aew-results:return-row';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function store(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // storage can be blocked; the page then simply has no previous / next links
  }
}

export function saveResultOrder(stops: ResultStop[], target: Store | null = store()): void {
  try {
    target?.setItem(ORDER_KEY, JSON.stringify(stops.slice(0, 3000)));
  } catch {
    /* over quota or blocked */
  }
}

export function readResultOrder(target: Store | null = store()): ResultStop[] {
  try {
    const parsed = JSON.parse(target?.getItem(ORDER_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((stop): stop is ResultStop =>
      Boolean(stop) && [stop.session, stop.student, stop.exam].every((id) => Number.isSafeInteger(id) && id > 0) && typeof stop.name === 'string');
  } catch {
    return [];
  }
}

/** Where a session sits in the saved order, and its neighbours. `index` is -1 when it is not in it. */
export function resultNeighbours(stops: ResultStop[], session: number) {
  const index = stops.findIndex((stop) => stop.session === session);
  return {
    index,
    total: stops.length,
    current: index >= 0 ? stops[index] : null,
    previous: index > 0 ? stops[index - 1] : null,
    next: index >= 0 && index < stops.length - 1 ? stops[index + 1] : null,
  };
}

/** The review page notes the answer it shows, so the list can put the focus back on that row. */
export function rememberReturnRow(session: number, target: Store | null = store()): void {
  try {
    target?.setItem(RETURN_KEY, String(session));
  } catch {
    /* blocked */
  }
}

/** Reads the noted row without clearing it (a render may run twice); clear it from an effect. */
export function readReturnRow(target: Store | null = store()): string | null {
  try {
    const value = target?.getItem(RETURN_KEY) ?? null;
    return value && /^\d+$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function clearReturnRow(target: Store | null = store()): void {
  try {
    target?.removeItem(RETURN_KEY);
  } catch {
    /* blocked */
  }
}
