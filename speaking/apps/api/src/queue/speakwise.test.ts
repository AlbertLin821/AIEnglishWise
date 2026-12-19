import { describe, expect, it, vi } from 'vitest';
import { SPEAKING_DA_LABELS, scoreLabel } from '@speakingwise/shared';
import { LearningMaterialsController } from '../exams/learning-materials.module.js';
import { gradeBookScore, publicScore } from '../common/public-score.js';
import { AttemptAiService } from '../attempts/attempt-ai.module.js';
import { commitTurn, evaluateSpeakWise } from './speakwise.js';
import { matchWords } from './word-match.js';

describe('SpeakWise 3.0 read / repeat alignment', () => {
  it('reproduces both omission examples and counts words, not characters', () => {
    const read = matchWords(
      1,
      'The workshop starts at nine. Please bring your student card.',
      'The workshop starts nine. Please bring your card.',
      true,
    );
    expect(read).toMatchObject({
      match_percent: 80,
      level: 2,
      errors: [
        { op: 'omit', expected: 'at', position: 4 },
        { op: 'omit', expected: 'student', position: 9 },
      ],
    });
    const repeat = matchWords(
      6,
      'Please return the books before the library closes.',
      'Please return books before library closes.',
      true,
    );
    expect(repeat).toMatchObject({
      match_percent: 75,
      level: 2,
      errors: [
        { op: 'omit', position: 3 },
        { op: 'omit', position: 6 },
      ],
    });
    expect(repeat.practice_only?.en).toContain('first difference');
  });
  it('supports contractions, insertions, replacements and all four levels', () => {
    expect(matchWords(6, 'We’re ready!', "we're ready", true)).toMatchObject({ level: 0, errors: [] });
    expect(
      matchWords(
        1,
        'one two three four five six seven eight nine ten',
        'zero one two three four five six seven eight nine ten',
        true,
      ),
    ).toMatchObject({ level: 1, errors: [{ op: 'insert', after: 0, heard: 'zero' }] });
    expect(matchWords(6, 'one two three four five', 'one new three', true)).toMatchObject({
      level: 3,
      errors: [{ op: 'replace', expected: 'two', heard: 'new' }, { op: 'omit' }, { op: 'omit' }],
      practice_only: { cue: 'one two three four / five' },
    });
    expect(matchWords(1, 'one two three', '...', true).status).toBe('retest');
  });
  it('keeps the repeat target out of exam feedback', () => {
    const result = matchWords(6, 'one secret three', 'one two three', false);
    expect(result.practice_only).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});

const task = {
  userId: 'u',
  taskId: 'opinion',
  id: 'a1',
  mode: 'PRACTICE',
  questionIndex: 0,
  promptSnapshot: 'Tell your classmates about AI in writing.',
  assessmentSnapshot: { taskType: 'EXPRESS_OPINION', questionVersion: 'v1', aiSettings: { levelBand: 'B1' } },
};
const baseline = { A: 2, B: 3, C: 4, D: 4 };
const provider = (result: unknown) => ({ provider: 'test', model: 'test-model', result });
function assessment(scores = baseline, daScores = [3, 4, 1, 2, 4]) {
  return provider({
    status: 'scored',
    dynamic_assessment: {
      overall_summary: '先練習語意銜接。',
      dimensions: Object.keys(SPEAKING_DA_LABELS).map((key, i) => ({
        key, score: daScores[i], quote: 'I think',
      })),
    },
    assessment: Object.fromEntries(
      Object.entries(scores).map(([k, score]) => [
        k,
        {
          score,
          quote: 'I think',
          why_zh: '引用原話',
          hint_zh: '再說一次',
          hint_en: 'Try again',
          example_en: 'I ___',
        },
      ]),
    ),
  });
}
function setup() {
  const generateJson = vi.fn();
  const db = {
    attempt: { findFirst: vi.fn().mockResolvedValue(null) },
    speakingBaseline: {
      findUnique: vi.fn().mockResolvedValue({ scores: baseline }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $executeRaw: vi.fn(),
  };
  const run = (answer: string, t: Parameters<typeof evaluateSpeakWise>[2] = task) =>
    evaluateSpeakWise(db as never, { generateJson } as never, t, answer, []);
  function record(score: Awaited<ReturnType<typeof run>>) {
    db.attempt.findFirst.mockResolvedValue({ id: 'old', reviews: [], score: { details: score } });
  }
  return { db, generateJson, run, record };
}

describe('SpeakWise graded practice', () => {
  it('keeps examples and sample recordings unavailable during active guidance or review', async () => {
    const db = { attempt: { findFirst: vi.fn() } };
    const materials = new LearningMaterialsController(db as never, {} as never, {} as never, {} as never);
    const actor = { id: 'u', role: 'STUDENT' };
    const saved = {
      userId: 'u',
      mode: 'PRACTICE',
      assessmentSnapshot: { rubricVersion: 'speakwise-v3', learningMaterial: { exampleZh: 'Example' } },
    };
    for (const result of [
      null,
      { status: 'matched', practice_only: { cue: 'try' } },
      { status: 'ready' },
      { status: 'review' },
      { status: 'retest' },
    ]) {
      db.attempt.findFirst.mockResolvedValue({
        ...saved,
        score: result ? { details: { speakWise: { version: '3.0', ...result } } } : null,
      });
      await expect(materials.get(actor, task.taskId, { attemptId: task.id })).rejects.toThrow(/guided practice/);
      await expect(materials.audio(actor, task.taskId, { attemptId: task.id })).rejects.toThrow(/guided practice/);
    }
    db.attempt.findFirst.mockResolvedValue({
      ...saved,
      score: { details: { speakWise: { version: '3.0', status: 'independent' } } },
    });
    expect(await materials.get(actor, task.taskId, { attemptId: task.id })).toMatchObject({ exampleZh: 'Example' });
  });
  it('reports the latest teacher decision while preserving the raw assessment', () => {
    const score = { overall: null, details: { speakWise: { version: '3.0', status: 'review', kind: 5 } } };
    const approved = gradeBookScore(score, [{ dimensions: { A: 0, B: 2, C: 3, D: 5 } }, { dimensions: baseline }]);
    expect(scoreLabel(approved!)).toBe('10 / 20');
    expect(scoreLabel(score, 'en')).toBe('Review needed');
    expect(score.details.speakWise.status).toBe('review');
  });
  it('includes earlier interview questions but never the next question', async () => {
    const { run, generateJson } = setup();
    generateJson.mockResolvedValue(assessment());
    await run('I think this matters.', {
      ...task,
      mode: 'EXAM',
      questionIndex: 1,
      assessmentSnapshot: {
        ...task.assessmentSnapshot,
        taskType: 'TAKE_INTERVIEW',
        content: {
          questions: [{ text: 'earlier question' }, { text: 'current question' }, { text: 'a future question' }],
        },
      },
    });
    const payload = generateJson.mock.calls[0]![1];
    expect(payload.task).toContain('earlier question');
    expect(payload.task).not.toContain('a future question');
  });
  it('stores the first free response as an immutable baseline with guidance for the next task', async () => {
    const { run, db, generateJson } = setup();
    db.speakingBaseline.findUnique.mockResolvedValue(null);
    generateJson.mockResolvedValue(assessment());
    const result = await run('I think we can use it.');
    await commitTurn(db as never, task, result);
    expect(result.speakWise).toMatchObject({ baseline: true, total: 13, status: 'scored', primary: ['A'] });
    expect(result.speakWise.student).toBeUndefined();
    expect(db.speakingBaseline.createMany).toHaveBeenCalledWith({
      data: { userId: 'u', attemptId: 'a1', scores: baseline },
      skipDuplicates: true,
    });
    expect(generateJson).toHaveBeenCalledTimes(1);
  });
  it('does not infer a baseline from repeated text or request the language model', async () => {
    const { run, generateJson } = setup();
    const repeat = {
      ...task,
      questionIndex: 1,
      assessmentSnapshot: {
        ...task.assessmentSnapshot,
        taskType: 'LISTEN_AND_REPEAT',
        content: {
          sentences: [
            { index: 1, text: 'First.' },
            { index: 2, text: 'Second.' },
          ],
        },
      },
    };
    const result = await run('Second', repeat);
    expect(result.speakWise).toMatchObject({ kind: 6, status: 'matched', level: 0, match_percent: 100 });
    expect(result.baselineCandidate).toBeFalsy();
    expect(generateJson).not.toHaveBeenCalled();
  });
  it('returns five grounded practice dimensions without exposing the private grade book', async () => {
    const { run, record, generateJson } = setup();
    generateJson.mockResolvedValue(assessment());
    const one = await run('I think we should use AI.');
    expect(one.speakWise).toMatchObject({ status: 'ready', round: 1 });
    expect(one.promptVersion).toBe('speakwise-v3-da5-v1');
    expect(generateJson.mock.calls[0]?.[0]).toContain('dynamic_assessment');
    expect(generateJson.mock.calls[0]?.[1]).toMatchObject({ timing: null, level_band: 'B1' });
    const visible = publicScore({ overall: one.overall, details: one, dimensions: one.dimensions });
    expect(visible).toMatchObject({ overall: null, dimensions: {} });
    const da = visible?.details?.speakWise?.dynamicAssessment;
    expect(da?.dimensions.map(row => row.key)).toEqual(Object.keys(SPEAKING_DA_LABELS));
    expect(da?.dimensions.map(row => row.needs_support)).toEqual([true, false, true, true, false]);
    expect(da?.dimensions[0]?.action_hint).toContain('Although ___');
    expect(da?.dimensions[1]?.diagnosis).toContain('獨立');
    expect(scoreLabel(visible!, 'en')).toEqual('Practicing');
    expect(JSON.stringify(visible)).not.toMatch(/privateTurn|evidence|total|scores|level|focus|task_key/);
    record(one);
    const two = await run('I think AI helped me with a verb.');
    expect(two.speakWise).toMatchObject({ status: 'ready', round: 2 });
    record(two);
    const three = await run('I think AI helped a little.');
    expect(three.speakWise).toMatchObject({ status: 'review', round: 3 });
    expect(three.overall).toBeNull();
    expect(publicScore({ details: three })?.details?.speakWise).not.toHaveProperty('dynamicAssessment');
    expect(generateJson).toHaveBeenCalledTimes(3);
  });
  it('sends an unchanged transcript to review without requesting another AI score', async () => {
    const { run, record, generateJson } = setup();
    generateJson.mockResolvedValueOnce(assessment());
    record(await run('I think so.'));
    expect((await run('I  think so.')).speakWise.status).toBe('review');
    expect(generateJson).toHaveBeenCalledTimes(1);
  });
  it('ends independently at four and holds invalid evidence without a zero', async () => {
    const { run, generateJson } = setup();
    generateJson.mockResolvedValueOnce(assessment({ A: 5, B: 4, C: 5, D: 4 }, [4, 4, 4, 4, 4])).mockResolvedValueOnce(assessment());
    expect((await run('I think that is enough.')).speakWise).toMatchObject({
      status: 'independent',
      total: 18,
    });
    const review = await run('The quote cannot be found.');
    expect(review.speakWise.status).toBe('review');
    expect(review.overall).toBeNull();
  });
  it('grades free response exams without practice prompts and blocks the old advice route', async () => {
    const { run, generateJson } = setup();
    const exam = { ...task, mode: 'EXAM' };
    generateJson.mockResolvedValue(assessment());
    for (const [type, kind] of Object.entries({
      DESCRIBE_PICTURE: 2,
      RESPOND_QUESTIONS: 3,
      RESPOND_USING_INFORMATION: 4,
      EXPRESS_OPINION: 5,
      TAKE_INTERVIEW: 7,
      IELTS_PART_2: 8,
    })) {
      const result = await run('I think it is useful.', {
        ...exam,
        assessmentSnapshot: { ...exam.assessmentSnapshot, taskType: type },
      });
      expect(result.speakWise).toMatchObject({ kind, status: 'scored', total: 13 });
      expect(result.speakWise.student).toBeUndefined();
      expect(result.speakWise.dynamicAssessment).toBeUndefined();
    }
    expect(generateJson).toHaveBeenCalledTimes(6);
    const api = new AttemptAiService({ attempt: { findUnique: async () => exam } } as never, {} as never);
    await expect(api.generate({ id: 'u' }, 'a1', { requestId: 'id', kind: 'advice' })).rejects.toThrow(
      /No separate AI advice/,
    );
  });
});
