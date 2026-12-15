import { ConfigService } from '@nestjs/config';
import { ScoringService } from './scoring.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildPracticeRevisionPrompt } from './writing-prompts';

function service(values: Record<string, string> = {}) {
  return new ScoringService({} as PrismaService, { get: (key: string) => values[key] } as ConfigService);
}

describe('Chinese writing provider isolation', () => {
  it('does not fall back to English when Chinese configuration is missing', async () => {
    const scoring = service({ OPENAI_API_KEY: 'test-english' });
    const english = jest.spyOn(scoring, 'scoreAI');
    await expect(scoring.runPracticeRevision({ questionType: 'chinese_writing', promptText: '我的家鄉', studentAnswer: '我的家鄉有美麗的山。' })).rejects.toThrow('中文批改尚未設定');
    expect(english).not.toHaveBeenCalled();
  });

  it('uses the dedicated model and client for Chinese advice', async () => {
    const scoring = service({ CHINESE_AI_API_KEY: 'test-chinese', CHINESE_AI_MODEL: 'chinese-model', CHINESE_AI_BASE_URL: 'https://example.test/v1', OPENAI_API_KEY: 'backup' });
    const call = jest.spyOn(scoring, 'scoreWithOpenAI').mockResolvedValue({ score: 0, feedback: 'ZH: 加入具體例子。', model: 'chinese-model' });
    await scoring.runPracticeRevision({ questionType: 'chinese_writing', promptText: '我的家鄉', studentAnswer: '家鄉很美。' });
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0][2]).toBe('chinese-model');
    expect(call.mock.calls[0][1]?.baseURL).toBe('https://example.test/v1');
    expect(call.mock.calls[0][0]).toContain('不套用英文');
  });

  it('creates Chinese revision snapshots even when English feedback is configured', () => {
    const prompt = buildPracticeRevisionPrompt({ questionType: 'chinese_writing', promptText: '題目', studentAnswer: '中文作答', feedbackLanguage: 'en-vi' });
    expect(prompt).toContain('chinese-writing-v1');
    expect(prompt).toContain('ZH:');
    expect(prompt).not.toContain('VI:');
  });

  it('rejects Chinese scores with a missing rubric dimension', () => {
    const scoring = service() as any;
    const item = { answerId: 2, questionId: 2, type: 'chinese_writing', aiScore: 80, aiFeedback: '內容清楚',
      rubricSubscores: { taskCompletion: 4, coherenceCohesion: 4, grammaticalRangeAccuracy: 4 } };
    const raw = JSON.stringify({ sessions: [{ sessionId: 1, items: [item] }] });
    expect(() => scoring.parseWritingBatchResponse(raw, [{ sessionId: 1, items: [item] }])).toThrow('missing a rubric score');
  });

  it('separates mixed-language submissions and preserves each model', async () => {
    const scoring = service({ CHINESE_AI_API_KEY: 'test-chinese', CHINESE_AI_MODEL: 'chinese-model' });
    const batch = (id: number) => JSON.stringify({ sessions: [{ sessionId: 1, overallFeedbackEn: '', overallFeedbackZh: '評語', overallFeedbackVi: '', items: [{ answerId: id, questionId: id, aiScore: 80, aiFeedback: '內容清楚', writingScore: 4, cefrLevel: null, rubricSubscores: {taskCompletion: 4, coherenceCohesion: 4, lexicalResource: 3, grammaticalRangeAccuracy: 4} }] }] });
    const english = jest.spyOn(scoring as any, 'callBatchGradingModel').mockResolvedValue({ raw: batch(1), modelUsed: 'english-model' });
    // Each provider receives its own request, so both answers use the first request-local ID.
    const chinese = jest.spyOn(scoring as any, 'callChineseBatch').mockResolvedValue(batch(1));
    const item = (id: number, type: string) => ({ answerId: id, questionId: id, orderNum: id, type, maxPoints: 100, promptText: '題目', studentAnswer: id === 2 ? '中文稿件' : 'English draft' });
    const result = await (scoring as any).gradeWritingByLanguage([{ sessionId: 1, aiSettings: { scorePrompt: 'ENGLISH_ONLY_RUBRIC', chineseScorePrompt: 'CHINESE_ONLY_RUBRIC' }, items: [item(1, 'essay_writing'), item(2, 'chinese_writing')] }]);
    expect(english.mock.calls[0][0]).not.toContain('中文稿件');
    expect(chinese.mock.calls[0][1]).not.toContain('English draft');
    expect(chinese.mock.calls[0][1]).toContain('CHINESE_ONLY_RUBRIC');
    expect(chinese.mock.calls[0][1]).not.toContain('ENGLISH_ONLY_RUBRIC');
    expect(result.models.get(1)).toBe('english-model');
    expect(result.models.get(2)).toBe('chinese-model');
    expect(result.parsed[0].items).toHaveLength(2);
    expect(result.parsed[0].items[0]).toMatchObject({ answerId: 1, questionId: 1, aiScore: 80, writingScore: 4 });
    expect(result.parsed[0].items[1]).toMatchObject({ answerId: 2, questionId: 2, aiScore: 75, writingScore: 3.75, cefrLevel: null });
  });
});

describe('Chinese writing OpenAI backup', () => {
  const settings = {
    CHINESE_AI_API_KEY: 'test-chinese', CHINESE_AI_MODEL: 'chinese-model',
    CHINESE_AI_BASE_URL: 'https://example.test/v1', OPENAI_API_KEY: 'test-backup', AI_MODEL: 'gpt-4o-mini',
  };
  const advice = { questionType: 'chinese_writing', promptText: '我的家鄉', studentAnswer: '家鄉很美。' };
  const paper = { sessionId: 21, items: [
    { answerId: 31, questionId: 51, type: 'chinese_writing', studentAnswer: '中文稿件' },
  ] };
  const batch = { sessions: [{ sessionId: 1, overallFeedbackZh: '整體結構清楚。', items: [{
    answerId: 1, questionId: 1, aiFeedback: '內容完整。',
    rubricSubscores: { taskCompletion: 4, coherenceCohesion: 4, lexicalResource: 3, grammaticalRangeAccuracy: 4 },
  }] }] };
  const completion = (data: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
  afterEach(() => { jest.restoreAllMocks(); });

  it('keeps Chinese instructions and tags the backup model after a network failure', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected call')).mockRejectedValueOnce(new Error('network unreachable'))
      .mockResolvedValueOnce(completion({ feedback: 'ZH: 請加入家鄉的景色。' }));
    const scorer = service(settings);
    await expect(scorer.runPracticeRevision(advice)).resolves.toEqual({
      model: 'gpt-4o-mini', feedback: 'ZH: 請加入家鄉的景色。',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [primary, backup] = fetcher.mock.calls.map(call => JSON.parse(String(call[1]?.body)));
    expect(primary.model).toBe('chinese-model');
    expect(backup.messages).toEqual(primary.messages);
    expect(backup.messages[0].content).toContain('中文');
    expect(backup.messages[0].content).toContain('家鄉很美。');
    expect(backup.model).toBe('gpt-4o-mini');
  });

  it('validates advice from both clients and never sends either response to English scoring', async () => {
    const scorer = service(settings);
    const english = jest.spyOn(scorer, 'scoreAI');
    const call = jest.spyOn(scorer, 'scoreWithOpenAI').mockResolvedValue({ score: 0, model: 'fixture', feedback: 'EN: Incorrect language.' });
    const validate = jest.fn();
    await expect(scorer.scoreChineseAI('作文', validate)).rejects.toThrow('指定語言');
    expect(validate).toHaveBeenCalledTimes(2);
    expect(call.mock.calls.map(c => c[3])).toEqual([{ timeout: 45000, maxRetries: 0 }, { timeout: 60000, maxRetries: 0 }]);
    expect(english).not.toHaveBeenCalled();
  });

  it('does not retry cancellation or substitute a provider when the OpenAI key is missing', async () => {
    for (const [key, error] of [
      ['test-backup', Object.assign(new Error('cancelled'), { name: 'AbortError' })],
      ['', new Error('network unreachable')],
    ] as const) {
      const scorer = service({ ...settings, OPENAI_API_KEY: key });
      const call = jest.spyOn(scorer, 'scoreWithOpenAI').mockRejectedValue(error);
      await expect(scorer.runPracticeRevision(advice)).rejects.toBe(error);
      expect(call).toHaveBeenCalledTimes(1);
    }
  });

  it('retries invalid Chinese scoring with the same isolated JSON request, preserving both model names', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected call')).mockResolvedValueOnce(completion({ sessions: [] }))
      .mockResolvedValueOnce(completion(batch));
    const scorer = service(settings) as any;
    jest.spyOn(scorer, 'callBatchGradingModel').mockResolvedValue({
      raw: JSON.stringify({ sessions: [{ sessionId: 1, items: [{ answerId: 1, questionId: 1, aiScore: 65, aiFeedback: 'Good work.' }] }] }),
      modelUsed: 'english-model',
    });
    const result = await scorer.gradeWritingByLanguage([{ ...paper, items: [
      ...paper.items, { answerId: 32, questionId: 52, type: 'essay_writing', studentAnswer: 'English draft' },
    ] }]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [primary, backup] = fetcher.mock.calls.map(call => JSON.parse(String(call[1]?.body)));
    expect(backup.messages).toEqual(primary.messages);
    expect(backup.response_format.type).toBe('json_object');
    expect(backup.messages[0].content).toContain('中文稿件');
    expect(backup.messages[0].content).not.toContain('English draft');
    expect(result.models.get(31)).toBe('gpt-4o-mini');
    expect(result.models.get(32)).toBe('english-model');
    expect(result.parsed[0].items).toContainEqual(expect.objectContaining({ answerId: 31, aiScore: 75, writingScore: 3.75, cefrLevel: null }));
  });

  it('rejects missing configuration before scoring and rejects malformed backup scores', async () => {
    const missing = service({ OPENAI_API_KEY: 'test-backup' }) as any;
    const unused = jest.spyOn(missing, 'callChineseBatch');
    await expect(missing.gradeWritingByLanguage([paper])).rejects.toThrow('中文批改尚未設定');
    expect(unused).not.toHaveBeenCalled();
    const scorer = service(settings) as any;
    const call = jest.spyOn(scorer, 'callChineseBatch').mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(JSON.stringify(batch).replace('lexicalResource', 'missing'));
    await expect(scorer.gradeWritingByLanguage([paper])).rejects.toThrow('missing a rubric score');
    expect(call).toHaveBeenCalledTimes(2);
  });
});
