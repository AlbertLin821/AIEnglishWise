import { speakWiseFromDetails, type SpeakWiseResult } from '@speakingwise/shared';

import { isScores, routeEfl } from '../toolkit.js';
import { parseSpeakingDa } from '../queue/speaking-da.js';

export const latestReview = {
  orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
  take: 1,
  select: { dimensions: true },
};

/** The grade book uses the latest teacher decision. The original AI assessment stays on the attempt. */
export function gradeBookScore<T extends { details: unknown; overall: number | null }>(
  score: T | null,
  reviews?: Array<{ dimensions: unknown }>,
) {
  const source = speakWiseFromDetails(score?.details);
  const scores = reviews?.[0]?.dimensions;
  if (!score || !source || !isScores(scores) || [1, 6].includes(source.kind)) return score;
  const approved = routeEfl(scores);
  return {
    ...score,
    overall: approved.total * 5,
    dimensions: scores,
    details: {
      speakWise: { version: source.version, kind: source.kind, status: 'scored', ...approved, reviewed: true },
    },
  };
}

export function studentSpeakWise(result: SpeakWiseResult | null): SpeakWiseResult | null {
  if (result?.status === 'ready') {
    const { version, kind, status, round, student, selfCheck, dynamicAssessment } = result;
    return { version, kind, status, round, student, selfCheck, dynamicAssessment };
  }
  if (!result || !['review', 'retest'].includes(result.status)) return result;
  const { scores, total, evidence, primary, secondary, level, focus, action, dynamicAssessment, ...student } = result;
  return student;
}

/** Keep full rubric results for teachers without leaking the next practice turn. */
export function staffScore<T extends { details: unknown }>(score: T | null) {
  if (!score || !speakWiseFromDetails(score.details)) return score;
  const { privateTurn, gradedTranscript, ...details } = score.details as Record<string, unknown>;
  return { ...score, details };
}

export function publicCafp(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { raw: _raw, ...assessment } = value as Record<string, unknown>;
  return assessment;
}

/** Saved grading inputs and raw provider output are audit data, never student payloads. */
export function publicScoreDetails(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const visible = Object.fromEntries(
    ['provider', 'strengths', 'improvements', 'cafp', 'timingEvidence']
      .filter((key) => source[key] !== undefined)
      .map((key) => [key, key === 'cafp' ? publicCafp(source[key]) : source[key]]),
  );
  let sw = studentSpeakWise(speakWiseFromDetails(value));
  if (sw?.dynamicAssessment && typeof source.gradedTranscript === 'string') {
    const cleaned = parseSpeakingDa(sw.dynamicAssessment, source.gradedTranscript);
    if (cleaned) sw = { ...sw, dynamicAssessment: cleaned };
  }
  return sw ? { ...visible, speakWise: sw } : visible;
}

export function publicScore<T extends { details?: unknown }>(score: T | null | undefined) {
  const hide = ['ready', 'review', 'retest'].includes(speakWiseFromDetails(score?.details)?.status ?? '');
  return score
    ? {
        ...score,
        ...(score.details !== undefined ? { details: publicScoreDetails(score.details) } : {}),
        ...(hide ? { overall: null, dimensions: {} } : {}),
      }
    : score;
}
