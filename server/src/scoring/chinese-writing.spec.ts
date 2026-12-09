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
    const scoring = service({ CHINESE_AI_API_KEY: 'test-chinese', CHINESE_AI_MODEL: 'chinese-model', CHINESE_AI_BASE_URL: 'https://example.test/v1' });
    const call = jest.spyOn(scoring, 'scoreWithOpenAI').mockResolvedValue({ score: 0, feedback: 'ZH: 加入具體例子。', model: 'chinese-model' });
    await scoring.runPracticeRevision({ questionType: 'chinese_writing', promptText: '我的家鄉', studentAnswer: '家鄉很美。' });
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
    const chinese = jest.spyOn(scoring as any, 'callChineseBatch').mockResolvedValue(batch(2));
    const item = (id: number, type: string) => ({ answerId: id, questionId: id, orderNum: id, type, maxPoints: 100, promptText: '題目', studentAnswer: id === 2 ? '中文稿件' : 'English draft' });
    const result = await (scoring as any).gradeWritingByLanguage([{ sessionId: 1, aiSettings: { scorePrompt: 'ENGLISH_ONLY_RUBRIC', chineseScorePrompt: 'CHINESE_ONLY_RUBRIC' }, items: [item(1, 'essay_writing'), item(2, 'chinese_writing')] }]);
    expect(english.mock.calls[0][0]).not.toContain('中文稿件');
    expect(chinese.mock.calls[0][1]).not.toContain('English draft');
    expect(chinese.mock.calls[0][1]).toContain('CHINESE_ONLY_RUBRIC');
    expect(chinese.mock.calls[0][1]).not.toContain('ENGLISH_ONLY_RUBRIC');
    expect(result.models.get(1)).toBe('english-model');
    expect(result.models.get(2)).toBe('chinese-model');
    expect(result.parsed[0].items).toHaveLength(2);
    expect(result.parsed[0].items[0]).toMatchObject({ aiScore: 80, writingScore: 4 });
    expect(result.parsed[0].items[1]).toMatchObject({ aiScore: 75, writingScore: 3.75, cefrLevel: null });
  });
});
