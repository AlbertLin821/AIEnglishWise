export function publicCafp(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { raw: _raw, ...assessment } = value as Record<string, unknown>;
  return assessment;
}

/** Saved grading inputs and raw provider output are audit data, never student payloads. */
export function publicScoreDetails(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  return Object.fromEntries(['provider', 'strengths', 'improvements', 'cafp', 'timingEvidence'].filter(key => source[key] !== undefined).map(key => [key, key === 'cafp' ? publicCafp(source[key]) : source[key]]));
}

export function publicScore<T extends { details?: unknown }>(score: T | null | undefined) {
  return score ? { ...score, ...(score.details !== undefined ? { details: publicScoreDetails(score.details) } : {}) } : score;
}
