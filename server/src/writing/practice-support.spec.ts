import { fitsSupport, supportLength } from './practice-support';

describe('practice support length', () => {
  it('counts Chinese characters and English words as one 字 each', () => {
    expect(supportLength('試著用 effective 這個字')).toBe(6 + 1);
  });

  it('needs an example and about 50 to 70 字', () => {
    const body = '你可以說明清楚的溝通如何幫助病人理解病情和遵守用藥，也讓醫師正確判斷症狀，';
    expect(fitsSupport(body + '例如病人說清楚過敏史，醫師就不會開錯藥。')).toBe(true);
    expect(fitsSupport(body + '這樣內容會更完整，也更容易達到字數要求。')).toBe(false);
    expect(fitsSupport('例如寫一個理由。')).toBe(false);
    const accuracy = '你之前寫了 I go doctor 和 I sick，例如第一句的動詞時態和介系詞都要再檢查，第二句少了一個動詞，請你自己找出問題並重新寫一次，確認時態一致。';
    expect(fitsSupport(accuracy, true, 'accuracy')).toBe(true);
    expect(fitsSupport(accuracy + '應該是 I was sick。', false, 'accuracy')).toBe(false);
    expect(fitsSupport(accuracy.replace('少了一個動詞', '缺少 was'), true, 'accuracy')).toBe(false);
  });
});
