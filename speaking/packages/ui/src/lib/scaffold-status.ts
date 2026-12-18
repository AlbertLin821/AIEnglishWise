import { SCAFFOLD_CRITERIA, type ScaffoldCriterion } from '@speakingwise/shared';

type CriterionScore = { key: ScaffoldCriterion; score: number | 'NA' | 'REVIEW' | null };

/** No hint was returned. Only four passing scores prove that every criterion passed. */
export function emptyScaffoldStatus(rows: readonly CriterionScore[] | undefined, threshold: number) {
  if (!rows) return 'waiting';
  const scores = SCAFFOLD_CRITERIA.map(key => rows.find(row => row.key === key)?.score);
  const valid = scores.filter((score): score is number => typeof score === 'number' && score >= 0 && score <= 5);
  if (valid.some(score => score < threshold)) return 'unavailable';
  if (valid.length !== SCAFFOLD_CRITERIA.length) return 'incomplete';
  return 'passed';
}
