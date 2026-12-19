import { describe, expect, it } from 'vitest';
import { SPEAKING_DA_LABELS } from '@speakingwise/shared';
import { parseSpeakingDa } from './speaking-da.js';

const answer = 'I take the bus. It is slow. It is cheap.';
const example = '前一句的重點分散，試著用 Although ___, ___. 例如 Although the bus is slow, it is cheap. 換你用這個句型表達自己的選擇。';
const dimensions = Object.keys(SPEAKING_DA_LABELS).map((key, index) => ({
  key, score: [3, 4, 1, 2, 4][index], quote: answer, max_score: 5, needs_support: false,
  diagnosis: '使用簡單短句。', action_hint: example, self_check: '檢查：有使用連接詞嗎？',
}));

describe('speaking dynamic assessment', () => {
  it('orders the five keys, enforces the scale and preserves the complete paragraph', () => {
    const report = parseSpeakingDa({ dimensions: [...dimensions].reverse() }, answer);
    expect(report?.dimensions[0]).toMatchObject({
      key: 'complexity', label: 'Complexity（語言複雜度）', score: 3, max_score: 4, needs_support: true,
      quote: answer, action_hint: example, self_check: '有使用連接詞嗎？',
    });
    expect(report?.dimensions.map(d => d.needs_support)).toEqual([true, false, true, true, false]);
  });
  it('repairs invalid hints without inventing scores', () => {
    const report = parseSpeakingDa({
      dimensions: dimensions.map(({ key, quote, score }) => ({ key, quote, score, action_hint: 'Level 1 想一想' })),
    }, answer);
    for (const row of report!.dimensions) {
      expect(row.action_hint).not.toContain('Level');
      expect(row.self_check).toContain('？');
      if (row.needs_support) expect(row.action_hint).toContain('___');
      else expect(row.diagnosis).toContain('獨立');
    }
  });
  it('keeps the contextual model when the AI omitted the blank', () => {
    const hint = '兩個短句可以合併。例如：I take the bus because it is affordable. 換你說。';
    const report = parseSpeakingDa({
      dimensions: [{ ...dimensions[0], action_hint: hint }, ...dimensions.slice(1)],
    }, answer);
    expect(report?.dimensions[0]?.action_hint).toContain('I take the bus because it is affordable.');
    expect(report?.dimensions[0]?.action_hint).toContain('I take the bus because ___.');
    expect(report?.dimensions[1]?.action_hint).not.toContain('___');
  });
  it('rejects invented quotes, repeated keys, invalid scores and incomplete assessments', () => {
    for (const invalid of [{ quote: 'I take a taxi.' }, { key: 'fluency' }, { score: 0 }, { score: 2.5 }, { score: 5 }]) {
      expect(parseSpeakingDa({ dimensions: [{ ...dimensions[0], ...invalid }, ...dimensions.slice(1)] }, answer)).toBeNull();
    }
    expect(parseSpeakingDa({ dimensions: dimensions.slice(1) }, answer)).toBeNull();
  });
  it('repairs misplaced blanks and avoids claiming a correctly spoken phrase was omitted', () => {
    const text = 'I prefer working in a team.';
    const report = parseSpeakingDa({
      dimensions: dimensions.map(item => ({
        ...item, quote: text, score: 3, diagnosis: '你缺少冠詞（a team）。',
        action_hint: '你只有短句，可以用 because 補充理由，例如："I prefer teamwork because we can help each other.___"，換你試試看。',
      })),
    }, text);
    expect(report?.dimensions[0]?.action_hint).toContain('I prefer ___ because ___.');
    expect(report?.dimensions[0]?.action_hint).toContain('I prefer teamwork because we can help each other.');
    expect(report?.dimensions[0]?.action_hint).not.toContain('.___');
    expect(report?.dimensions[1]?.diagnosis).not.toContain('缺少');
    expect(parseSpeakingDa(report, text)).toEqual(report);
  });
  it.each([
    ['I think working in a team helps us learn from each other.', 'I think ___.'],
    ['I believe this can help because we work together.', 'I believe ___ because ___.'],
    ['I was responsible for drawing the map.', 'I was responsible for ___.'],
    ['First, we drew a map. Then, we built houses. Finally, we painted the roofs.', 'First, ___. Then, ___. Finally, ___.'],
    ['We finished on time. This shows that cooperation helped.', 'For example, ___. This shows that ___.'],
  ])('preserves the transferable structure from %s', (sample, frame) => {
    const report = parseSpeakingDa({
      dimensions: dimensions.map(row => ({ ...row, action_hint: `試著加入細節。例如：「${sample}___」請換一個例子。` })),
    }, answer);
    expect(report?.dimensions[0]?.action_hint).toContain(frame);
    expect(report?.dimensions[0]?.action_hint).toContain(sample);
  });
});
