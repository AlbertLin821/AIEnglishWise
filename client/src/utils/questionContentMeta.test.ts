import { describe, expect, it } from 'vitest';
import { mergeQuestionContentMeta, parseQuestionContentMeta } from './questionContentMeta';

describe('variable question hints', () => {
  it('retains five hints through saving and reopening', () => {
    const hints = Array.from({ length: 5 }, (_, i) => ({ level: i + 1, contentHtml: `<p>Hint ${i + 1}</p>` }));
    expect(parseQuestionContentMeta(mergeQuestionContentMeta(null, { hints })).hints).toEqual(hints);
  });

  it('removes all hints without removing other question metadata', () => {
    const saved = mergeQuestionContentMeta({ hints: [{ level: 1, contentHtml: 'Old hint' }], directionsHtml: 'Write an essay.' }, { hints: [] });
    expect(parseQuestionContentMeta(saved).hints ?? []).toEqual([]);
    expect(parseQuestionContentMeta(saved).directionsHtml).toBe('Write an essay.');
  });

  it('rejects fractional and nonpositive hint numbers', () => {
    expect(parseQuestionContentMeta({ hints: [0, -1, 1.5, 4].map(level => ({ level, contentHtml: 'Hint' })) }).hints?.map(hint => hint.level)).toEqual([4]);
  });
});
