import { cafpFromDetails } from './cafp.js';

/** Practice-set criteria, in the order teachers write scaffolds; hint level 1-4 holds each one. */
export const SCAFFOLD_CRITERIA = ['fluency', 'accuracy', 'complexity', 'task'] as const;
export type ScaffoldCriterion = (typeof SCAFFOLD_CRITERIA)[number];
export type ScaffoldRow = { key: ScaffoldCriterion; score: number | null };

/**
 * Reads the four practice criteria from a CAFP score. Task completion uses
 * Pragmatics & Cohesion, which the rubric defines as relevance and organization.
 */
export function scaffoldRows(details: unknown): ScaffoldRow[] | null {
  const cafp = cafpFromDetails(details);
  if (!cafp) return null;
  const pick = (dimension: string) => cafp.dimensions.find(row => row.dimension === dimension)?.score ?? null;
  return [
    { key: 'fluency', score: pick('fluency') },
    { key: 'accuracy', score: pick('accuracy') },
    { key: 'complexity', score: pick('complexity') },
    { key: 'task', score: pick('pragmaticsCohesion') },
  ];
}

/** Criteria scoring below the threshold open their scaffold in the next activity. */
export function openScaffolds(rows: ScaffoldRow[] | null, threshold: number): ScaffoldCriterion[] {
  return rows ? rows.filter(row => row.score !== null && row.score < threshold).map(row => row.key) : [];
}
