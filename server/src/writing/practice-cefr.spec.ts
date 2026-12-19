import { writingAiFetch } from '../nkust-fetch';
import { gradeWithAi } from './practice-activities.service';
import { CRITERIA, openScaffolds } from './practice-scaffolds';
import { assessEfl, writingCefrRubric } from './toolkit';

jest.mock('../nkust-fetch', () => ({
  NKUST_BASE_URL: 'https://example.invalid',
  writingAiFetch: jest.fn(),
}));

const answer = 'I was sick, so I need two more days.';
const task = 'Ask for an extension.';
const fetchMock = jest.mocked(writingAiFetch);
const original = process.env;
beforeEach(() => {
  process.env = { ...original, NKUST_AI_API_KEY: '', OPENAI_API_KEY: 'test' };
  fetchMock.mockReset();
});
afterEach(() => { process.env = original; });

function respond(quote: string, scores = [4, 3, 3, 3, 2], extra = '') {
  const rows = CRITERIA.map((key, i) => ({
    key, score: scores[i], quote: i === 0 ? quote : 'I was sick',
    zh: '你有交代生病的原因和需要的天數。可以補上具體的繳交日期，讓老師更容易安排時間。' + extra,
    en: 'Give a specific date.', focusZh: '補充日期', focusEn: 'Give a date',
  }));
  const content = JSON.stringify({ rows, level: 'B1', next: 'Try again', corrections: [] });
  fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] }));
}

it('uses five independent 1–4 practice scores without changing the formal test rubric', async () => {
  const generate = jest.fn().mockResolvedValue({ status: 'retest' });
  await assessEfl('writing', task, answer, generate);
  expect(generate.mock.calls[0][0]).toContain(writingCefrRubric);
  await assessEfl('speaking', task, answer, generate);
  expect(generate.mock.calls[1][0]).not.toContain(writingCefrRubric);
  respond('two more days');
  const result = await gradeWithAi(task, answer);
  const { messages } = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(messages[0].content).not.toContain(writingCefrRubric);
  expect(messages[0].content).toContain('Organization & Coherence');
  expect(messages[0].content).toContain('integer scores 1-4');
  expect(messages[0].content).not.toContain('Short factual answers may earn 5');
  expect(JSON.parse(messages[1].content)).not.toHaveProperty('threshold');
  expect(result.promptVersion).toBe('writing-da-2.0.0');
  expect(result.rows[0]).toMatchObject({ score: 4, max_score: 4, quote: 'two more days' });
  expect(openScaffolds(result.rows, 4)).toEqual(['organization', 'complexity', 'accuracy', 'pragmatics']);
  expect(openScaffolds(result.rows, 3)).toEqual(openScaffolds(result.rows, 5));
});

it('retries an invented quotation and preserves verified B1 scores on all five axes', async () => {
  respond('I was ill');
  respond('I was sick', [3, 3, 3, 3, 3]);
  const result = await gradeWithAi(task, answer);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(openScaffolds(result.rows, 4)).toEqual(CRITERIA);
});

it.each([0, 3.5, 5])('rejects invalid DA score %s instead of treating it as passing', async (score) => {
  respond('invented');
  respond('I was sick', [score, 3, 3, 3, 3]);
  await expect(gradeWithAi(task, answer)).rejects.toThrow();
});

it('keeps a verified assessment even if the explanation exceeds the suggested length', async () => {
  respond('I was sick', [2, 1, 2, 2, 2], '也可以交代目前的進度，讓老師判斷多給兩天能否如期完成這次作業，並了解你需要的協助。');
  expect((await gradeWithAi(task, answer)).rows[0].score).toBe(2);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
