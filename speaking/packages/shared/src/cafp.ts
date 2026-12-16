import { speakWiseFromDetails } from './speakwise.js';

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
export function scoreLabel(score: { overall: number | null; details?: unknown }, locale = 'zh-TW'): string {
  const sw = speakWiseFromDetails(score.details);
  if (sw) {
    if (sw.status === 'review') return locale === 'en' ? 'Review needed' : locale === 'vi' ? 'Cần xem xét' : '待複核';
    if (sw.status === 'retest') return locale === 'en' ? 'Retest needed' : locale === 'vi' ? 'Cần thi lại' : '待補測';
    if (sw.status === 'ready' && sw.total === undefined) return locale === 'en' ? 'Practicing' : locale === 'vi' ? 'Đang luyện tập' : '練習中';
    if (sw.match_percent !== undefined) return sw.match_percent + '%';
    if (sw.total !== undefined) return sw.total + ' / 20';
    return '…';
  }
  const cafp = cafpFromDetails(score.details);
  return cafp ? `${cafp.overall.toFixed(1)} / 5` : `${score.overall} / 100`;
}
