import { mediatePractice, practiceMediation } from './practice-mediation';
import { CRITERIA, type ActivityRow } from './practice-scaffolds';
import { writingAiFetch } from '../nkust-fetch';

jest.mock('../nkust-fetch', () => ({
  NKUST_BASE_URL: 'https://campus.invalid',
  writingAiFetch: jest.fn(),
}));

const input = {
  previousTask: 'Explain the importance of hand hygiene.',
  answer: 'Clean hands protect people.',
  targetContext: 'Nursing students',
  nextTask: 'How can nurses put a patient at ease?',
  corrections: [],
  level: 'B1',
};
const rows: ActivityRow[] = CRITERIA.map((key, index) => ({
  key, score: [1, 2, 3, 4, 4][index], max_score: 4, quote: input.answer, zh: '根據上次的作答給分。', en: 'Graded.',
}));
const fetchMock = jest.mocked(writingAiFetch);
const summary = '上次提出看法，這題先補充理由與例子。';
const hint = '上一題只說明一個想法，這次試著用 First, ___ 再加上 In addition, ___，換成自己的兩個方法。';
const stretch = '再試一種更精確的搭配。';

function mockModel(change?: (dimensions: Record<string, unknown>[]) => void) {
  fetchMock.mockImplementationOnce(async (_url, options) => {
    const { messages, temperature, response_format } = JSON.parse(String(options?.body));
    const request = JSON.parse(messages[1].content);
    expect(temperature).toBe(0.25);
    expect(response_format.type).toBe('json_object');
    expect(messages[0].content).toContain('Organization & Coherence');
    expect(request).toMatchObject({
      prev_question: input.previousTask, student_essay: input.answer, target_context: input.targetContext,
      next_question: input.nextTask, student_level: 'B1',
    });
    const dimensions = request.scores.map((score: { needs_support: boolean }) => ({
      ...score,
      diagnosis: score.needs_support ? '上次的句子較簡單。' : '你已能獨立完成。',
      action_hint: score.needs_support ? hint : stretch,
      self_check: '你已經檢查過了嗎？',
    }));
    change?.(dimensions);
    const content = JSON.stringify({ overall_summary: summary, dimensions: dimensions.reverse() });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
}

beforeEach(() => {
  jest.replaceProperty(process, 'env', { OPENAI_API_KEY: 'test', AI_MODEL: 'gpt-4o' });
  fetchMock.mockReset();
});
afterEach(() => { jest.restoreAllMocks(); });

it('projects the specified JSON contract in rubric order even if the model shuffles rows', async () => {
  mockModel();
  const result = practiceMediation(await mediatePractice(rows, input));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.overall_summary).toBe(summary);
  expect(result.dimensions?.map((d) => d.key)).toEqual([
    'content_task_completion', 'organization_coherence', 'complexity', 'accuracy', 'pragmatic_appropriateness',
  ]);
  expect(result.dimensions?.[1]).toEqual({
    key: 'organization_coherence', label: 'Organization & Coherence（組織與連貫性）',
    score: 2, max_score: 4, needs_support: true, quote: input.answer,
    diagnosis: '上次的句子較簡單。', action_hint: hint, self_check: '你已經檢查過了嗎？',
  });
  expect(result.dimensions?.[3]).toMatchObject({ needs_support: false, action_hint: stretch });
});

it('keeps valid mediation and replaces invented quotes, altered marks, staged hints and duplicate keys', async () => {
  mockModel((d) => {
    d[0].quote = 'not in this essay';
    d[1].score = 4;
    d[2].action_hint = 'Level 1 ' + hint;
    d.push(d[3]);
  });
  const result = practiceMediation(await mediatePractice(rows, input));
  expect(result.dimensions?.map((d) => d.score)).toEqual([1, 2, 3, 4, 4]);
  for (const d of result.dimensions!.slice(0, 4)) {
    expect(d.quote).toBe(input.answer);
    expect(d.action_hint).not.toBe(hint);
    expect(d.action_hint).not.toBe(stretch);
    expect(d.action_hint).not.toContain('Level');
  }
  expect(result.dimensions?.[4].action_hint).toBe(stretch);
});

it('still generates a stretch goal for every dimension if nothing needs support', async () => {
  mockModel();
  const result = practiceMediation(await mediatePractice(rows.map((row) => ({ ...row, score: 4 })), input));
  expect(result.dimensions?.map((d) => d.action_hint)).toEqual(Array(5).fill(stretch));
  expect(result.dimensions?.every((d) => !d.needs_support)).toBe(true);
});

it('keeps a personalized example while adding a missing sentence frame and repairing mixed script', async () => {
  const example = 'When a patient is anxious, a nurse can listen.';
  const original = '上一題只用了短句，這題可以说 ' + example;
  mockModel((d) => { d[2].action_hint = original; });
  fetchMock.mockImplementationOnce(async (_url, options) => {
    const { messages } = JSON.parse(String(options?.body));
    const { texts } = JSON.parse(messages[1].content);
    expect(texts).toHaveLength(1);
    const content = JSON.stringify({ texts: [texts[0].replace('说', '說')] });
    return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
  });
  const result = practiceMediation(await mediatePractice(rows, input));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const complexity = result.dimensions?.[2];
  expect(complexity?.action_hint).toContain('上一題只用了短句，這題可以說 ' + example);
  expect(complexity?.action_hint).toContain('___');
  expect(complexity?.quote).toBe(input.answer);
  expect(result.dimensions?.[4].action_hint).toBe(stretch);
});

it('never lets script repair change English, including when the second pass returns a different example', async () => {
  const example = 'Nurses can smile.';
  mockModel((d) => { d[2].action_hint = '試著加上語氣柔和的動作，可以说 ' + example; });
  const content = JSON.stringify({ texts: ['可改成 Give medicine.'] });
  fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  const result = practiceMediation(await mediatePractice(rows, input));
  const complexity = result.dimensions?.[2];
  expect(complexity?.action_hint).toContain(example);
  expect(complexity?.action_hint).not.toMatch(/说|medicine/);
});

it('keeps a frame and a complete example in every fallback when the coaching request fails', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  const result = practiceMediation(await mediatePractice(rows.map(row => ({ ...row, score: 2 })), input));
  expect(result.dimensions).toHaveLength(5);
  for (const dimension of result.dimensions!) {
    expect(dimension.action_hint).toContain('___');
    expect(dimension.action_hint).toMatch(/例如 [A-Z][A-Za-z ,]+[.?]/);
    expect(dimension.self_check).toContain('？');
  }
});

it('uses the verified feedback when a full coaching request fails, without sending it again', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  const graded = rows.map(row => ({ ...row, focus: '補上細節' }));
  const offline = practiceMediation(await mediatePractice(graded, input));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(offline.dimensions?.[0]).toMatchObject({
    quote: input.answer, diagnosis: rows[0].zh, action_hint: expect.stringMatching(/^補上細節。/),
  });
  mockModel();
  const online = practiceMediation(await mediatePractice(graded, input));
  expect(online.overall_summary).toBe(summary);
  expect(online.dimensions?.[0].action_hint).toBe(hint);
  expect(online.dimensions?.[0].action_hint).not.toBe(offline.dimensions?.[0].action_hint);
});
