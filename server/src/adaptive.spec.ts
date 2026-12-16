import { allowance, stage, planSteps, validateGrade, keys, type Grade, type Entry } from './adaptive';
import { PATH_METADATA } from '@nestjs/common/constants';
import { AdaptiveController } from './adaptive.controller';
import { assignedQuestion, nextSupport } from './adaptive-routing';
import { scaffolds, writingScaffolds } from './adaptive-diagnosis';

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
  corrections: [
    {
      original: 'I goes',
      fix: 'I go',
      examples: ['I go home.'],
      reason: 'Agreement',
    },
  ],
};
describe('adaptive practice', () => {
  it('preserves the previous CEFR allowance for work without a recorded diagnosis', () => {
    expect(['Below A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(allowance)).toEqual([3, 3, 2, 1, 0, 0, 0]);
    const steps = Array.from({ length: 7 }, (_, i) => ({
      prompt: 'Describe the park.',
      hints: i > 0 && i < 6 ? ['a', 'b', 'c'] : [],
    }));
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
  it('rejects missing hints on newly published tasks', () => {
    expect(() =>
      planSteps([{ prompt: 'A' }, { prompt: 'B', hints: ['only one'] }, { prompt: 'C' }]),
    ).toThrow();
  });
});

describe('adaptive writing question selection', () => {
  const base = {
    prompt: 'Write about your city.',
    hints: ['read', 'develop', 'connect'],
  };
  const variant = {
    ...base,
    focus: 'content',
    difficulty: 'guided',
    prompt: 'Describe your favorite place.',
  } as const;
  const makePlan = (variants: (typeof variant)[]) => [
    { prompt: 'Pre', hints: [] },
    { ...base, variants },
    { prompt: 'Post', hints: [] },
  ];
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
    const previous = {
      ...entry,
      opened: 7,
      available: 3,
      difficulty: 'guided' as const,
    };
    const improved = nextSupport({ ...previous, overall: 80 }, 3);
    expect(improved).toEqual({ difficulty: 'standard', available: 2 });
    for (const overall of [60, 79, null]) {
      expect(nextSupport({ ...previous, ...improved, overall }, 0)).toEqual(improved);
    }
    expect(nextSupport({ ...previous, overall: 0 }, 3)).toEqual({
      difficulty: 'guided',
      available: 3,
    });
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
});

describe('four writing criteria', () => {
  const base = {
    prompt: 'Write about your city.',
    hints: ['purpose', 'links', 'words', 'syntax'],
  };
  const variant = {
    prompt: 'Ask the mayor for a quiet study room.',
    hints: ['request', 'reason', 'precise word', 'modal verb'],
    focus: 'grammaticalRangeAccuracy',
    difficulty: 'standard',
  };
  const plan = planSteps([base, { ...base, variants: [variant] }, base, base, base]);
  function scored(scores: Grade['rows'][number]['score'][], threshold = 4): Entry {
    const rows = writingScaffolds.map((key, i) => ({
      ...grade.rows[i],
      key,
      score: scores[i],
    }));
    const result = validateGrade(
      {
        ...grade,
        level: 'B1',
        rows: rows.reverse(),
        diagnosis: {
          priority: ['lexicalResource'],
          reasonEn: '',
          reasonZh: '',
        },
      },
      answer,
      false,
      false,
      false,
      threshold,
    );
    return {
      ...result,
      answer,
      opened: 0,
      available: 0,
      start: '',
      prompt: 'Pre',
      date: '',
    };
  }

  it('uses the last four scores and the hints of the actual question, including after a regression', () => {
    const pre = scored([5, 3, 4, 2]);
    expect(pre.overall).toBe(70);
    const current = stage(plan, [pre]);
    expect(current.hintKinds).toEqual(['grammaticalRangeAccuracy', 'coherenceCohesion']);
    expect(assignedQuestion(plan[1], current)).toEqual({
      prompt: variant.prompt,
      matchedVariant: true,
      hints: ['modal verb', 'reason'],
    });
    const passed = {
      ...scored([4, 4, 4, 4]),
      opened: 3,
      difficulty: current.difficulty,
    };
    const next = stage(plan, [pre, passed]);
    expect(next).toMatchObject({
      difficulty: 'challenge',
      available: 0,
      hintKinds: [],
    });
    expect(next.focus).toBeUndefined();
    expect(assignedQuestion(plan[2], next)).toEqual({
      prompt: base.prompt,
      hints: [],
      matchedVariant: false,
    });
    const lower = { ...scored([5, 5, 3.5, 5]), difficulty: next.difficulty };
    const lastPractice = stage(plan, [pre, passed, lower]);
    expect(lastPractice).toMatchObject({
      difficulty: 'challenge',
      available: 1,
      hintKinds: ['lexicalResource'],
    });
    expect(assignedQuestion(plan[3], lastPractice).hints).toEqual(['words']);
    expect(stage(plan, [pre, passed, lower, pre])).toMatchObject({
      practice: false,
      available: 0,
    });
  });

  it('compares each half score independently and does not turn missing evidence into a pass or failure', () => {
    expect(scored([4, 'NA', 'REVIEW', 5]).diagnosis).toMatchObject({
      priority: [],
      unscored: true,
    });
    expect(scored([2, 2, 0, 'NA'], 3).diagnosis?.priority).toEqual([
      'lexicalResource',
      'taskCompletion',
      'coherenceCohesion',
    ]);
    expect(scored([4, 3.5, 3, 5], 3).diagnosis?.priority).toEqual([]);
    expect(() => scored([4, 2.75, 3, 5])).toThrow();
    expect(() => scored(['NA', 'REVIEW', 'NA', 'REVIEW'])).toThrow();
  });

  it('matches every alternative by criterion and difficulty and rejects unsupported pairs', () => {
    const choices = writingScaffolds.flatMap((focus) =>
      ['guided', 'standard', 'challenge'].map((difficulty) => ({
        ...variant,
        focus,
        difficulty,
        prompt: focus + difficulty,
      })),
    );
    const makePlan = (variants: unknown) => planSteps([base, { ...base, variants }, base]);
    expect(makePlan(choices)[1].variants).toHaveLength(12);
    const prompts = writingScaffolds.flatMap((focus, i) =>
      [1, 4, 5].map((score) => {
        const scores = [score, score, score, score];
        scores[i] = score - (score === 5 ? 2 : 1);
        const state = stage(plan, [scored(scores)]);
        expect(state.focus).toBe(focus);
        const choice = assignedQuestion(makePlan(choices)[1], state);
        expect(choice.prompt).toBe(focus + state.difficulty);
        return assignedQuestion(plan[2], state).prompt;
      }),
    );
    expect(new Set(prompts).size).toBe(12);
    for (const variants of [
      [variant, variant],
      [{ ...variant, focus: 'grammar' }],
      [{ ...variant, difficulty: 'expert' }],
      [{ ...variant, prompt: ' ' }],
      [{ ...variant, hints: ['a'] }],
      [null],
      'invalid',
      [...choices, variant],
    ])
      expect(() => makePlan(variants)).toThrow();
    const question = { ...base, variants: [variant] };
    const tests = planSteps([question, question, question]);
    expect(tests[0]).toEqual({ prompt: base.prompt, hints: [], threshold: 4 });
    expect(tests[2]).toEqual({ prompt: base.prompt, hints: [] });
    expect(() => planSteps([base, { ...base, hints: ['a', 'b', 'c'] }, base])).toThrow();
  });
});
