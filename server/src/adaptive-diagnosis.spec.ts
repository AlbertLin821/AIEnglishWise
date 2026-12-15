import { ServiceUnavailableException } from '@nestjs/common';
import { assess, keys, version, type Grade } from './adaptive';
import { validateDiagnosis, type Diagnosis, type WritingContext } from './adaptive-diagnosis';

const prompt = 'Explain why a library is useful. Give an example.';
const answer = 'The library help me study.';
const diagnosis: Diagnosis = {
  priority: ['content', 'understanding', 'organization'],
  reasonZh: '你說圖書館有助於學習，但沒有舉例。可以補充在圖書館讀書的經驗。',
  reasonEn: 'You mention studying but give no example. Add a detail about studying at the library.',
};
const context: WritingContext = {
  difficulty: 'standard',
  used: ['understanding'],
  available: 2,
  adviceCount: 1,
  baseline: { level: 'A2', overall: 40 },
};
const grade: Grade = {
  level: 'B1',
  rows: keys.map((key) => ({
    key,
    score: 4,
    zh: '你已說明圖書館可以幫助你學習，但沒有舉出例子。請寫出自己曾經在圖書館完成的學習任務。',
    en: 'You explain why the library helps. Add a specific example.',
    focusZh: '舉例',
    focusEn: 'Give an example',
  })),
  next: 'Add an example. 舉個例子。',
  corrections: [{ original: 'help', fix: 'helps', reason: 'Agreement', examples: ['The library helps.'] }],
  overall: null,
  diagnosis,
};
const response = (value: unknown) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });

describe('writing scaffold diagnosis', () => {
  it.each([
    undefined,
    { ...diagnosis, priority: ['content', 'organization'] },
    { ...diagnosis, priority: ['content', 'organization', 'content'] },
    { ...diagnosis, priority: ['grammar', 'content', 'organization'] },
    { ...diagnosis, priority: [...diagnosis.priority, 'other'] },
    { ...diagnosis, reasonZh: 'Missing example.' },
    { ...diagnosis, reasonEn: '  ' },
    { ...diagnosis, reasonEn: 'x'.repeat(1001) },
  ])('rejects incomplete or unrecognized diagnosis %#', (value) => {
    expect(() => validateDiagnosis(value)).toThrow();
  });

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { OPENAI_API_KEY: 'fixture', AI_MODEL: 'fixture' });
  });
  afterEach(() => jest.restoreAllMocks());

  it('returns only validated diagnosis fields and uses only rubric scores for the total', async () => {
    const provider = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(response({ ...grade, overall: 7, diagnosis: { ...diagnosis, available: 3 } }));
    const result = await assess(prompt, answer, false, false, null, context);
    expect(provider).toHaveBeenCalledTimes(1);
    const { messages } = JSON.parse(String(provider.mock.calls[0]![1]?.body));
    expect(messages[0].content).toContain('organization');
    expect(messages[0].content).not.toContain('speech');
    expect(JSON.parse(messages[1].content)).toEqual({ prompt, answer, timing: null, context });
    expect(result).toMatchObject({ level: 'B1', overall: 80, model: 'fixture', promptVersion: version });
    expect(result.diagnosis).toEqual(diagnosis);
  });

  it('retries a missing diagnosis and rejects a malformed retry instead of guessing a ranking', async () => {
    const provider = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response({ ...grade, diagnosis: undefined }))
      .mockResolvedValueOnce(response({ ...grade, diagnosis: { ...diagnosis, priority: [] } }));
    await expect(assess(prompt, answer, false, false, null)).rejects.toThrow(ServiceUnavailableException);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('keeps coaching separate from the score and diagnosis', async () => {
    const provider = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(response({ corrections: grade.corrections }));
    const result = await assess(prompt, answer, true, false, null, context);
    const { messages } = JSON.parse(String(provider.mock.calls[0]![1]?.body));
    expect(messages[0].content).not.toContain('diagnosis');
    expect(JSON.parse(messages[1].content)).not.toHaveProperty('context');
    expect(result).toMatchObject({ overall: null, rows: [], corrections: grade.corrections });
    expect(result).not.toHaveProperty('diagnosis');
  });

  it('does not impose a writing diagnosis on a speaking assessment', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(response({ ...grade, diagnosis: undefined }));
    const result = await assess(prompt, answer, false, true, null);
    expect(result.rows.find((row) => row.key === 'fluency')?.score).toBe('REVIEW');
    expect(result).not.toHaveProperty('diagnosis');
    expect(result.promptVersion).toBe('adaptive-five-2');
  });
});
