import { fitsSupport, supportLength, revisionGuides, scaffoldForDisplay, writeSupport } from './practice-support';
import { eflModel } from './efl-model';

jest.mock('./efl-model', () => ({ eflModel: jest.fn() }));

it('keeps the original error and a relevant example when AI supplies a correction or long sentence', async () => {
  const quote = 'Yesterday I go park.';
  const generate = jest.fn().mockResolvedValue({
    accuracy: { action: '檢查過去式動詞是否正確，例如 go 改為 went，並確認介詞的使用。', example: 'Yesterday I went to the park.', check: '你的過去式動詞和介詞是否正確？' },
    task: { action: '說明你想加入美術社的原因，並舉出一件過去的美術作品作為例子，讓內容更具體。', example: '我想加入美術社是因為我很喜歡畫畫，尤其是上次在社區活動中設計的海報讓我很有成就感。', check: '你有寫出想加入的原因和過去的美術專案嗎？' },
  });
  jest.mocked(eflModel).mockReturnValue({ generate, models: [] });
  const result = await writeSupport({
    previousTask: 'Describe a trip', nextTask: 'Ask to join the art club', answer: quote, corrections: [],
    weak: [{ key: 'accuracy', quote, score: 1, zh: '時態', en: 'Tense' }, { key: 'task', score: 1, zh: '理由', en: 'Reason' }],
  });
  expect(result.accuracy).toContain(quote);
  expect(result.accuracy).not.toContain('went');
  expect(result.task).toContain('美術社');
  for (const text of Object.values(result)) expect(fitsSupport(text)).toBe(true);
});

describe('practice support length', () => {
  it('counts Chinese characters and English words as one 字 each', () => {
    expect(supportLength('試著用 effective 這個字')).toBe(6 + 1);
  });

  it('provides a complete guide even without a teacher or model hint', () => {
    for (const key of Object.keys(revisionGuides) as (keyof typeof revisionGuides)[]) {
      const guide = scaffoldForDisplay(key);
      expect(fitsSupport(guide, true, key)).toBe(true);
      expect(scaffoldForDisplay(key, guide)).toBe(guide);
    }
  });

  it('needs an example and a self-check around 50 字', () => {
    const body = '你可以說明清楚的溝通如何幫助病人理解病情和遵守用藥，也讓醫師正確判斷症狀，';
    expect(fitsSupport(body + '例如說出過敏史，再檢查有沒有說明結果。')).toBe(true);
    expect(fitsSupport(body + '例如病人說清楚過敏史，醫師就不會開錯藥。')).toBe(false);
    expect(fitsSupport(body + '這樣內容會更完整，也更容易達到字數要求。')).toBe(false);
    expect(fitsSupport('例如寫一個理由。')).toBe(false);
    const accuracy = '你之前寫了 I go doctor 和 I sick，例如第一句的動詞時態和介系詞都要再檢查，第二句少了一個動詞，請你自己找出問題並重新寫一次，確認時態一致。';
    expect(fitsSupport(accuracy, false, 'accuracy')).toBe(true);
    expect(fitsSupport(accuracy + '應該是 I was sick。', false, 'accuracy')).toBe(false);
    expect(fitsSupport(accuracy.replace('少了一個動詞', '缺少 was'), true, 'accuracy')).toBe(false);
  });
});
