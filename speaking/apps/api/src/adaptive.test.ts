import { describe, it, expect } from 'vitest';
import { allowance, stage, planSteps, validateGrade, keys, type Grade, type Entry } from './adaptive.js';
const answer = 'I goes home.';
const grade: Grade = {
  level: 'A2',
  next: 'Try again',
  overall: null,
  rows: keys.map((key, score) => ({
    key,
    score,
    zh: '用具體例子說明你的主張，再檢查每個動詞和主詞是否一致。',
    en: 'Check agreement.',
    focusZh: '動詞',
    focusEn: 'Verb',
  })),
  corrections: [{ original: 'I goes', fix: 'I go', examples: ['I go home.'], reason: 'Agreement' }],
};
describe('adaptive practice', () => {
  it('derives each tier only from the last result', () => {
    expect(['Below A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(allowance)).toEqual([3, 3, 2, 1, 0, 0, 0]);
    const steps = planSteps(
      Array.from({ length: 7 }, () => ({ prompt: 'Describe the park.', hints: ['a', 'b', 'c'] })),
    );
    expect(steps[0]?.hints).toEqual([]);
    expect(steps.at(-1)?.hints).toEqual([]);
    const history: Entry[] = [];
    ['A1', 'A2', 'A2', 'A1', 'B2', 'A1', 'C1'].forEach((level, i) => {
      const current = stage(steps, history);
      expect(current.available).toBe([0, 3, 2, 2, 3, 0, 0][i]);
      expect(current.practice).toBe(i > 0 && i < 6);
      history.push({
        ...grade,
        level,
        answer,
        opened: 0,
        available: current.available,
        prompt: 'Describe the park.',
        date: '',
        start: current.start,
      });
    });
  });
  it('excludes NA, retains zero, never converts missing evidence to zero', () => {
    const copy = structuredClone(grade);
    copy.rows[4]!.score = 'NA';
    expect(validateGrade(copy, answer, false, false).overall).toBe(30);
    expect(validateGrade(copy, answer, false, true).overall).toBeNull();
  });
  it('rejects invented excerpts and missing examples', () => {
    expect(() => validateGrade(grade, 'A different answer.', true, false)).toThrow();
    const copy = structuredClone(grade);
    copy.corrections[0]!.examples = [];
    expect(() => validateGrade(copy, answer, true, false)).toThrow();
  });
  it('requires three distinct positions in the hint sequence', () => {
    expect(() => planSteps([{ prompt: 'A' }, { prompt: 'B', hints: ['only one'] }, { prompt: 'C' }])).toThrow();
  });
});
