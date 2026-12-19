import type { Row } from '../adaptive';

/**
 * The four criteria of a practice set, in the order teachers write their scaffolds:
 * content development (the rubric's task row), language complexity, language accuracy, pragmatic appropriateness.
 */
export const CRITERIA = ['task', 'complexity', 'accuracy', 'pragmatics'] as const;
export type Criterion = (typeof CRITERIA)[number];
export type Scaffolds = Partial<Record<Criterion, string>>;
/**
 * The teacher-style explanation a student reads before the next activity: what went wrong last time,
 * their own sentences that show it, what to do this time, and optional grammar, vocabulary and a longer walk-through.
 */
export type Guide = { mistake: string; examples: string[]; steps: string[]; grammar?: string; vocabulary?: string[]; more?: string };
/** guide is the personalized explanation for the next activity (support is its older one-line form); focus is the grader's own short pointer. */
export type ActivityRow = { key: Criterion; quote?: string; score: number | 'NA' | 'REVIEW'; zh: string; en: string; focus?: string; support?: string; guide?: Guide };

/** Keeps the four practice criteria from current and legacy grades. */
export function activityRows(rows: Row[]): ActivityRow[] {
  return CRITERIA.map((key) => {
    const row = rows.find((item) => item.key === key);
    return { key, score: row?.score ?? 'NA', zh: row?.zh ?? '', en: row?.en ?? '', ...(row?.quote ? { quote: row.quote } : {}), ...(row?.focusZh ? { focus: row.focusZh } : {}) };
  });
}

/**
 * Criteria whose last score is below the threshold get their scaffold in the next activity.
 * A criterion without a numeric score gets no scaffold, because nothing shows it is weak.
 */
export function openScaffolds(rows: ActivityRow[] | undefined, threshold: number): Criterion[] {
  if (!rows) return [];
  return CRITERIA.filter((key) => {
    const score = rows.find((row) => row.key === key)?.score;
    return typeof score === 'number' && score < threshold;
  });
}

/** Reads teacher scaffolds from question JSON, ignoring anything that is not text. */
export function readScaffolds(contentJson: unknown): Scaffolds {
  const value = (contentJson as { scaffolds?: unknown } | null)?.scaffolds;
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(CRITERIA.flatMap((key) => {
    const text = (value as Record<string, unknown>)[key];
    return typeof text === 'string' && text.trim() ? [[key, text.trim()]] : [];
  }));
}

/** Removes teacher scaffolds from a question before it reaches a student. */
export function withoutScaffolds<T extends { contentJson?: unknown }>(question: T, hideHints = false): T {
  const json = question.contentJson;
  if (!json || typeof json !== 'object' || Array.isArray(json)) return question;
  const { scaffolds: _hidden, ...rest } = json as Record<string, unknown>;
  if (hideHints) delete rest.hints;
  return { ...question, contentJson: rest };
}
