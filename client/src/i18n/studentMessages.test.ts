import { describe, expect, it } from 'vitest';
import { getStudentString } from './studentMessages';

describe('studentMessages', () => {
  it('keeps the chart placeholder free of approximate word counts', () => {
    expect(
      getStudentString('zh-TW', 'exam.chartPlaceholderWithCount', { count: '70–100' }),
    ).toBe('請在此描述圖表…');
  });

  it('has every corpus string in both languages, without an em dash', () => {
    const keys = ['button', 'title', 'placeholder', 'search', 'close', 'collocates', 'before', 'after', 'examples', 'examplesCapped',
      'empty', 'invalid', 'error', 'retry', 'loading', 'idle', 'noNeighbours', 'unavailable'];
    for (const locale of ['zh-TW', 'en'] as const)
      for (const key of keys) {
        const text = getStudentString(locale, `corpus.${key}`, { shown: 50, total: 43 });
        expect(text).not.toBe(`corpus.${key}`);
        expect(text.trim()).not.toBe('');
        expect(text).not.toContain('—');
        expect(text).not.toContain('{{');
      }
    expect(getStudentString('zh-TW', 'corpus.examples', { shown: 50, total: 43 })).toBe('例句（顯示 50 筆，共 43 筆）');
    expect(getStudentString('zh-TW', 'corpus.button')).toBe('語料庫');
    expect(getStudentString('en', 'corpus.button')).toBe('Corpus');
    expect(getStudentString('zh-TW', 'corpus.empty')).toBe('語料庫裡找不到這個詞，請檢查拼字，或改查較短的片語');
    expect(getStudentString('zh-TW', 'corpus.examplesCapped', { shown: 50 })).toBe('符合的句子很多，只統計前面一部分，顯示前 50 筆例句');
    expect(getStudentString('en', 'corpus.examplesCapped', { shown: 50 })).toBe('Many sentences match, so only the first part was counted. Showing the first 50 examples');
    expect(getStudentString('zh-TW', 'corpus.unavailable')).toBe('這次作答目前不能使用語料庫。');
    expect(getStudentString('en', 'corpus.unavailable')).toBe('The corpus is not available for this attempt.');
  });
});
