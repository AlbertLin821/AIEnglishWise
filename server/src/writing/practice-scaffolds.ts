import type { Row } from '../adaptive';

/** Keep the stored keys stable for existing exams and historical grades. */
export const CRITERIA = ['task', 'organization', 'complexity', 'accuracy', 'pragmatics'] as const;
export type Criterion = (typeof CRITERIA)[number];
export const WRITING_DIMENSIONS = {
  task: { key: 'content_task_completion', en: 'Content Development / Task Completion', zh: '內容發展與任務達成' },
  organization: { key: 'organization_coherence', en: 'Organization & Coherence', zh: '組織與連貫性' },
  complexity: { key: 'complexity', en: 'Complexity', zh: '語言複雜度' },
  accuracy: { key: 'accuracy', en: 'Accuracy', zh: '語言準確度' },
  pragmatics: { key: 'pragmatic_appropriateness', en: 'Pragmatic Appropriateness', zh: '語用適切性' },
} as const;
export type Scaffolds = Partial<Record<Criterion, string>>;
/**
 * The teacher-style explanation a student reads before the next activity: what went wrong last time,
 * their own sentences that show it, what to do this time, and optional grammar, vocabulary and a longer walk-through.
 */
export type Guide = { mistake: string; examples: string[]; steps: string[]; grammar?: string; vocabulary?: string[]; more?: string };
/** guide is the personalized explanation for the next activity (support is its older one-line form); focus is the grader's own short pointer. */
export type Mediation = { diagnosis: string; action_hint: string; self_check: string };
export type ActivityRow = {
  key: Criterion;
  quote?: string;
  score: number | 'NA' | 'REVIEW';
  max_score?: 4;
  zh: string;
  en: string;
  focus?: string;
  support?: string;
  guide?: Guide;
  mediation?: Mediation;
  overall_summary?: string;
};

/** Legacy grades have no organization mark. Do not infer one from a different rubric. */
export function activityRows(rows: Row[], dynamic = false): ActivityRow[] {
  return CRITERIA.filter((key) => key !== 'organization' || dynamic || rows.some((r) => r.key === key)).map((key) => {
    const row = rows.find((item) => item.key === key);
    return { key, score: row?.score ?? 'NA', zh: row?.zh ?? '', en: row?.en ?? '', ...(dynamic ? { max_score: 4 as const } : {}), ...(row?.quote ? { quote: row.quote } : {}), ...(row?.focusZh ? { focus: row.focusZh } : {}) };
  });
}

/**
 * Criteria whose last score is below the threshold get their scaffold in the next activity.
 * A criterion without a numeric score gets no scaffold, because nothing shows it is weak.
 */
export function openScaffolds(rows: ActivityRow[] | undefined, threshold: number): Criterion[] {
  if (!rows) return [];
  return CRITERIA.filter((key) => {
    const row = rows.find((row) => row.key === key);
    return typeof row?.score === 'number' && row.score < (row.max_score ?? threshold);
  });
}

/** Reads teacher scaffolds from question JSON, ignoring anything that is not text. */
export function readScaffolds(contentJson: unknown): Scaffolds {
  const value = (contentJson as { scaffolds?: unknown } | null)?.scaffolds;
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(CRITERIA.flatMap((key) => {
    const hints = value as Record<string, unknown>;
    const text = hints[key] ?? hints[WRITING_DIMENSIONS[key].key];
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
