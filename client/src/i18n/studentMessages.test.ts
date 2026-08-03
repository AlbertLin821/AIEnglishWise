import { describe, expect, it } from 'vitest';
import { getStudentString } from './studentMessages';

describe('studentMessages', () => {
  it('inserts the question-specific chart word-count range', () => {
    expect(
      getStudentString('zh-TW', 'exam.chartPlaceholderWithCount', { count: '70–100' }),
    ).toBe('請在此描述圖表（約 70–100 字）…');
  });
});
