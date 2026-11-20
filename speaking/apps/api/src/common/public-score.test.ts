import { describe, expect, it } from 'vitest';
import { publicScore, publicScoreDetails } from './public-score.js';

describe('public scoring payload', () => {
  it('retains assessment results while excluding saved grading inputs and raw provider fields', () => {
    const original = { provider: 'fixture', strengths: ['Clear response'], cafp: { overall: 3, raw: { privateReference: 'SECRET' } }, questionSnapshot: { teacherReference: 'SECRET', content: { sentences: [{ text: 'SECRET' }] } } };
    const safe = publicScoreDetails(original);
    expect(safe).toEqual({ provider: 'fixture', strengths: ['Clear response'], cafp: { overall: 3 } });
    expect(JSON.stringify(publicScore({ overall: 60, details: original }))).not.toContain('SECRET');
    expect(original.questionSnapshot.teacherReference).toBe('SECRET');
    expect(publicScore(null)).toBeNull();
  });
});
