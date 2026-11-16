import { describe, expect, it } from 'vitest';
import { getStudentString } from './studentMessages';

describe('studentMessages', () => {
  it('keeps the chart placeholder free of approximate word counts', () => {
    expect(
      getStudentString('zh-TW', 'exam.chartPlaceholderWithCount', { count: '70–100' }),
    ).toBe('請在此描述圖表…');
  });
});
