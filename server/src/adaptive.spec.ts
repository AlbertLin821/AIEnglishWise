import { allowance, stage, planSteps, validateGrade, keys, type Grade, type Entry } from './adaptive';
import { PATH_METADATA } from '@nestjs/common/constants';
import { AdaptiveController } from './adaptive.controller';
import { assignedQuestion, nextSupport } from './adaptive-routing';
import { scaffolds } from './adaptive-diagnosis';

it('exposes adaptive practice under the writing API prefix', () => {
  expect(Reflect.getMetadata(PATH_METADATA, AdaptiveController)).toBe('api/adaptive');
});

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
  it('preserves the previous CEFR allowance for work without a recorded diagnosis', () => {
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
    expect(() =>
      planSteps([{ prompt: 'A' }, { prompt: 'B', hints: ['only one'] }, { prompt: 'C' }]),
    ).toThrow();
  });
});

describe('adaptive writing question selection', () => {
  const base = { prompt: 'Write about your city.', hints: ['read', 'develop', 'connect'] };
  const variant = {
    ...base,
    focus: 'content',
    difficulty: 'guided',
    prompt: 'Describe your favorite place.',
  };
  const makePlan = (variants: unknown) =>
    planSteps([{ prompt: 'Pre' }, { ...base, variants }, { prompt: 'Post' }]);
  const entry: Entry = {
    ...grade,
    level: 'B1',
    answer,
    opened: 0,
    available: 0,
    prompt: 'Pre',
    date: '',
    start: '',
    diagnosis: {
      priority: ['content', 'organization', 'understanding'],
      reasonZh: '缺少例子。',
      reasonEn: 'Add detail.',
    },
  };

  it.each<[number | null, string, number]>([
    [0, 'guided', 3],
    [39, 'guided', 3],
    [40, 'guided', 2],
    [59, 'guided', 2],
    [60, 'standard', 1],
    [89, 'standard', 1],
    [90, 'challenge', 0],
    [null, 'standard', 1],
  ])(
    'uses a B1 pre-test score of %s to select the first task and hint allowance',
    (overall, difficulty, available) => {
      const plan = makePlan([variant]);
      const state = stage(plan, [{ ...entry, overall }]);
      expect(state).toMatchObject({ difficulty, available, focus: 'content' });
      const question = assignedQuestion(plan[1], state);
      expect(question.hints).toEqual(['develop', 'connect', 'read'].slice(0, available));
      expect(question.matchedVariant).toBe(difficulty === 'guided');
    },
  );

  it('changes at most one tier at a time, stays within limits and holds pending a review', () => {
    const previous = { ...entry, opened: 7, available: 3, difficulty: 'guided' as const };
    const improved = nextSupport({ ...previous, overall: 80 }, 3);
    expect(improved).toEqual({ difficulty: 'standard', available: 2 });
    for (const overall of [60, 79, null]) {
      expect(nextSupport({ ...previous, ...improved, overall }, 0)).toEqual(improved);
    }
    expect(nextSupport({ ...previous, overall: 0 }, 3)).toEqual({ difficulty: 'guided', available: 3 });
    expect(nextSupport({ ...previous, overall: 100, available: 0, difficulty: 'challenge' }, 0)).toEqual({
      difficulty: 'challenge',
      available: 0,
    });
  });

  it('keeps all nine focus and difficulty combinations distinct when there are no alternatives', () => {
    const plan = makePlan([]);
    const prompts = scaffolds.flatMap((focus) =>
      [20, 80, 100].map((overall) => {
        const priority = [focus, ...scaffolds.filter((key) => key !== focus)];
        const state = stage(plan, [{ ...entry, overall, diagnosis: { ...entry.diagnosis!, priority } }]);
        return assignedQuestion(plan[1], state).prompt;
      }),
    );
    expect(prompts.every((p) => p.startsWith(base.prompt))).toBe(true);
    expect(new Set(prompts).size).toBe(9);
  });

  it('does not assign invented labels to legacy numbered hints', () => {
    const plan = [{ prompt: 'Pre', hints: [] }, base, { prompt: 'Post', hints: [] }];
    const state = stage(plan, [{ ...entry, overall: 40 }]);
    expect(state.hintKinds).toBeUndefined();
    expect(assignedQuestion(plan[1], state).hints).toEqual(['read', 'develop']);
  });

  it('rejects ambiguous, unsupported or incomplete alternatives and keeps tests independent', () => {
    for (const variants of [
      [variant, variant],
      [{ ...variant, focus: 'grammar' }],
      [{ ...variant, difficulty: 'expert' }],
      [{ ...variant, prompt: ' ' }],
      [{ ...variant, hints: ['a'] }],
      [null],
      'invalid',
      Array(10).fill(variant),
    ])
      expect(() => makePlan(variants)).toThrow();
    const question = { ...base, variants: [variant] };
    const plan = planSteps([question, question, question]);
    for (const step of [plan[0], plan[2]]) expect(step).toEqual({ prompt: base.prompt, hints: [] });
  });
});
