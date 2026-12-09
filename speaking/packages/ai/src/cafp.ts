import type { ScoreInput, ScoreResult } from './types.js';
import { TASK_STRATEGY_VERSION } from './task-strategies.js';

import { CAFP_VERSION, CAFP_DIMENSIONS, type CafpDimension, type CafpAssessment } from '@speakingwise/shared';
export { CAFP_VERSION, CAFP_DIMENSIONS, type CafpDimension, type CafpAssessment } from '@speakingwise/shared';
export function roundCafp(value: number): number {
  if (!Number.isFinite(value) || value < 1 || value > 5) throw new Error('CAFP score outside 1–5');
  return Math.round(value * 2) / 2;
}
const text = (value: unknown, name: string, empty = false): string => {
  if (typeof value !== 'string' || value.length > 12000 || (!empty && !value.trim())) throw new Error(`Invalid CAFP ${name}`);
  return value;
};
export function parseCafp(raw: unknown, input: ScoreInput, provider: string, model: string, promptVersion: string): ScoreResult {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid CAFP result');
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.dimension_scores) || data.dimension_scores.length !== 4) throw new Error('CAFP requires exactly four dimensions');
  const seen = new Set<string>();
  const dimensions = data.dimension_scores.map(row => {
    if (!row || typeof row !== 'object') throw new Error('Invalid CAFP dimension');
    const r = row as Record<string, unknown>;
    if (!CAFP_DIMENSIONS.includes(r.dimension as CafpDimension) || seen.has(String(r.dimension))) throw new Error('Unknown or duplicate CAFP dimension');
    seen.add(String(r.dimension));
    if (typeof r.score !== 'number' || roundCafp(r.score) !== r.score) throw new Error('CAFP dimensions require half-point increments');
    const evidence = text(r.evidence, 'evidence');
    if (!input.transcript.includes(evidence)) throw new Error('CAFP evidence is absent from student transcript');
    return { dimension: r.dimension as CafpDimension, score: r.score, comment: text(r.comment, 'comment'), evidence };
  });
  if (!Array.isArray(data.revision_feedback) || data.revision_feedback.length > 4) throw new Error('Invalid CAFP revisions');
  const revisions = data.revision_feedback.map(row => {
    if (!row || typeof row !== 'object') throw new Error('Invalid CAFP revision');
    const r = row as Record<string, unknown>;
    if (!['surface', 'deep', 'pragmatics'].includes(String(r.category)) || !CAFP_DIMENSIONS.includes(r.dimension as CafpDimension)) throw new Error('Invalid CAFP revision category');
    const original = text(r.original, 'original');
    if (!input.transcript.includes(original)) throw new Error('Revision quote is absent from student transcript');
    const start = input.transcript.indexOf(original), occurrences = input.transcript.split(original).length-1;
    const revised = r.revised === '' ? '' : text(r.revised, 'revised');
    return { category: r.category as 'surface' | 'deep' | 'pragmatics', dimension: r.dimension as CafpDimension, original, revised, explanation: text(r.explanation, 'explanation'), start, end: start+original.length, occurrences };
  });
  const revisionException = text(data.revision_exception, 'revision exception', true);
  if (revisions.length < 3 && !revisionException.trim()) throw new Error('Fewer than three revisions require an explicit exception');
  const unroundedMean = dimensions.reduce((sum, dimension) => sum + dimension.score, 0) / 4;
  const overall = roundCafp(unroundedMean);
  const cafp: CafpAssessment = { rubricVersion: CAFP_VERSION, strategyVersion: TASK_STRATEGY_VERSION, scale: 5, overall, unroundedMean, overallEvaluation: text(data.overall_evaluation, 'overall evaluation'), dimensions, revisions, revisionException, feedbackLocale: input.locale, audioAssessment: 'not_assessed' };
  return { overall: overall * 20, dimensions: Object.fromEntries(dimensions.map(row => [row.dimension, row.score])), strengths: [cafp.overallEvaluation], improvements: revisions.map(row => row.explanation), provider, model, promptVersion, cafp };
}
