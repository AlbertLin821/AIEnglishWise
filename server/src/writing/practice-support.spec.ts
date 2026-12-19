import { readGuide, supportLength, revisionGuides, scaffoldForDisplay, writeSupport } from './practice-support';
import { eflModel } from './efl-model';

jest.mock('./efl-model', () => ({ eflModel: jest.fn() }));

const quote = 'Yesterday I go park.';
const answer = quote + ' It is fun.';
const weak = [
  { key: 'accuracy' as const, quote, score: 1, zh: '時態', en: 'Tense' },
  { key: 'task' as const, score: 1, zh: '理由', en: 'Reason' },
];
const guide = (mistake: string, examples: string[] = [quote]) => ({
  mistake, examples, steps: ['寫完先圈出時間詞，再看動詞。'], grammar: '講以前的事，動詞要變。I played yesterday.（我昨天玩。）',
  vocabulary: ['join — 加入'], more: '第一步：找時間詞。',
});

describe('writeSupport', () => {
  it('writes one teacher-style guide per weak criterion in a single request, with no length limit', async () => {
    const long = '你在上一次的練習中，講昨天的事卻用了現在的動詞。' + '讀的人會以為這是每天都做的事。'.repeat(20);
    const generate = jest.fn().mockResolvedValue({ accuracy: guide(long), task: guide('你在上一次的練習中只寫了結論，沒有說原因。', []) });
    jest.mocked(eflModel).mockReturnValue({ generate, models: [] });
    const result = await writeSupport({ previousTask: 'Describe a trip', nextTask: 'Ask to join the art club', answer, corrections: [], weak, level: 'A1' });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][1]).toMatchObject({ student_level: 'A1', criteria: ['accuracy', 'task'] });
    expect(result.accuracy).toMatchObject({ mistake: long, examples: [quote], vocabulary: ['join — 加入'], more: '第一步：找時間詞。' });
    expect(result.task!.examples).toEqual([]);
  });

  it('asks once more only for the criteria the first reply left out', async () => {
    const generate = jest.fn()
      .mockResolvedValueOnce({ accuracy: guide('你在上一次的練習中動詞沒有變。'), task: { mistake: '', steps: [] } })
      .mockResolvedValueOnce({ task: guide('你在上一次的練習中沒有說原因。', []) });
    jest.mocked(eflModel).mockReturnValue({ generate, models: [] });
    const result = await writeSupport({ previousTask: 'A', nextTask: 'B', answer, corrections: [], weak });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][1]).toMatchObject({ criteria: ['task'] });
    expect(Object.keys(result).sort()).toEqual(['accuracy', 'task']);
  });

  it('keeps a guide without the grammar note when the second try does no better', async () => {
    const thin = { mistake: '你在上一次的練習中動詞沒有變。', examples: [quote], steps: ['先圈出時間詞。'] };
    const generate = jest.fn().mockResolvedValueOnce({ accuracy: thin }).mockRejectedValueOnce(new Error('offline'));
    jest.mocked(eflModel).mockReturnValue({ generate, models: [] });
    const result = await writeSupport({ previousTask: 'A', nextTask: 'B', answer, corrections: [], weak: [weak[0]!] });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(result.accuracy).toMatchObject({ steps: ['先圈出時間詞。'] });
  });
});

describe('readGuide', () => {
  it('quotes only sentences the student really wrote, falling back to the grader quote', () => {
    const made = readGuide({ accuracy: guide('你在上一次的練習中動詞沒有變。', ['Yesterday I went to the park.']) }, weak[0]!, answer);
    expect(made!.examples).toEqual([quote]);
    const kept = readGuide({ accuracy: guide('你在上一次的練習中動詞沒有變。', ['It is  fun.', 'Not mine.']) }, weak[0]!, answer);
    expect(kept!.examples).toEqual(['It is  fun.']);
  });

  it('rejects a guide that does not explain the mistake or say what to do', () => {
    expect(readGuide({ accuracy: { mistake: 'Tense.', steps: ['Fix it'] } }, weak[0]!, answer)).toBeNull();
    expect(readGuide({ accuracy: { mistake: '你在上一次的練習中動詞沒有變。', steps: [] } }, weak[0]!, answer)).toBeNull();
    expect(readGuide({}, weak[0]!, answer)).toBeNull();
  });
});

describe('fallback scaffolds without AI', () => {
  it('counts Chinese characters and English words as one 字 each', () => {
    expect(supportLength('試著用 effective 這個字')).toBe(6 + 1);
  });

  it('provides a complete guide even without a teacher or model hint', () => {
    for (const key of Object.keys(revisionGuides) as (keyof typeof revisionGuides)[]) {
      const text = scaffoldForDisplay(key);
      expect(text).toContain('例如');
      expect(scaffoldForDisplay(key, text)).toBe(text);
    }
  });
});
