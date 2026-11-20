export const CAFP_VERSION = 'cafp-v1';
export const CAFP_DIMENSIONS = ['complexity', 'accuracy', 'fluency', 'pragmaticsCohesion'] as const;
export type CafpDimension = typeof CAFP_DIMENSIONS[number];
export interface CafpAssessment {
  rubricVersion: typeof CAFP_VERSION;
  strategyVersion?: string;
  scale: 5;
  overall: number;
  unroundedMean: number;
  overallEvaluation: string;
  dimensions: Array<{ dimension: CafpDimension; score: number; comment: string; evidence: string }>;
  revisions: Array<{ category: 'surface' | 'deep' | 'pragmatics'; dimension: CafpDimension; original: string; revised: string; explanation: string; start?: number; end?: number; occurrences?: number }>;
  revisionException: string;
  feedbackLocale: string;
  audioAssessment: 'not_assessed';
}
export function cafpFromDetails(details: unknown): CafpAssessment | null {
  if (!details || typeof details !== 'object') return null;
  const value = (details as { cafp?: CafpAssessment }).cafp;
  return value?.rubricVersion === CAFP_VERSION && value.scale === 5 && Number.isFinite(value.overall) && Array.isArray(value.dimensions) && Array.isArray(value.revisions) ? value : null;
}
export function scoreLabel(score: { overall: number; details?: unknown }): string {
  const cafp = cafpFromDetails(score.details);
  return cafp ? `${cafp.overall.toFixed(1)} / 5` : `${score.overall} / 100`;
}
