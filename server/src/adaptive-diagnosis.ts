import type { Difficulty } from './adaptive-routing';
import type { Row } from './adaptive';

// Keep the original order for already published three-hint activities.
export const scaffolds = ['understanding', 'content', 'organization'] as const;
export const writingScaffolds = [
  'taskCompletion',
  'coherenceCohesion',
  'lexicalResource',
  'grammaticalRangeAccuracy',
] as const;
export type WritingScaffold = (typeof writingScaffolds)[number];
export type Scaffold = (typeof scaffolds)[number] | WritingScaffold;

export type Diagnosis = {
  priority: Scaffold[];
  reasonZh: string;
  reasonEn: string;
  threshold?: number;
  unscored?: boolean;
};

// Only validated scores determine eligibility. Stable sorting keeps rubric order for ties.
export function writingDiagnosis(rows: Row[], threshold: number): Diagnosis {
  const needs = writingScaffolds
    .flatMap((key) => {
      const row = rows.find((item) => item.key === key);
      return row && typeof row.score === 'number' && row.score < threshold
        ? [{ key, score: row.score, row }]
        : [];
    })
    .sort((a, b) => a.score - b.score);
  const first = needs[0]?.row;
  const pending = rows.some((row) => typeof row.score !== 'number');
  return {
    threshold,
    ...(pending && { unscored: true }),
    priority: needs.map(({ key }) => key),
    reasonZh: first?.zh ?? (pending ? '已有分數的向度都已達標。其餘向度尚無分數。' : '四項都已達標。'),
    reasonEn:
      first?.en ??
      (pending
        ? 'All scored criteria met the target. Other criteria are unscored.'
        : 'All four criteria met the target.'),
  };
}

export type WritingContext = {
  difficulty?: Difficulty;
  used: Scaffold[];
  available: number;
  adviceCount: number;
  baseline?: { level: string; overall: number | null };
};

export const diagnosisInstructions = `
Score only the current written answer against the assigned prompt. Estimate CEFR independently on this answer.
For the diagnosis only, consider context.baseline (pre-test), difficulty, scaffolds opened (used), available count and adviceCount when present. Never deduct points for support use or assume that opening a hint proves a weakness.
Include a top-level object "diagnosis" with "priority" (an array of the three lowercase English keys below, each exactly once), "reasonZh" (Traditional Chinese string) and "reasonEn" (equivalent English string).
Rank by usefulness for this learner's next writing practice, most useful first.
- understanding (理解題目) targets a misread prompt, purpose, audience or missing task requirement.
- content (內容整理) targets choosing relevant ideas, developing reasons and selecting concrete supporting details when the task is understood.
- organization (組織寫作) targets ordering and linking ideas, paragraph structure and cohesion when the ideas are present.
In each reason, identify specific evidence in this answer and explain why the first scaffold fits in one or two concise sentences. Do not assume all three are weaknesses. If no gap is apparent, recommend a concrete extension. If evidence is uncertain, say so. Align "next" with that priority without inventing a new question or guaranteeing future hints.`;

export function validateDiagnosis(value: unknown): Diagnosis {
  if (!value || typeof value !== 'object') throw Error('Missing writing diagnosis');
  const { priority, reasonZh, reasonEn } = value as Partial<Diagnosis>;
  if (
    !Array.isArray(priority) ||
    priority.length !== scaffolds.length ||
    !scaffolds.every((key) => priority.includes(key))
  ) {
    throw Error('Expected a ranking of all three writing scaffolds');
  }
  if (
    typeof reasonZh !== 'string' ||
    typeof reasonEn !== 'string' ||
    reasonZh.length > 500 ||
    reasonEn.length > 1000 ||
    !/[\u3400-\u9fff]/.test(reasonZh) ||
    !/[a-zA-Z]/.test(reasonEn)
  ) {
    throw Error('Expected bilingual evidence for the writing diagnosis');
  }
  return { priority, reasonZh: reasonZh.trim(), reasonEn: reasonEn.trim() };
}
