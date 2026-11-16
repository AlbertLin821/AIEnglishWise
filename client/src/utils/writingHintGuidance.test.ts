import { describe, expect, it } from 'vitest';
import { getWritingHintGuidance, normalizeWritingHintLevel } from './writingHintGuidance';

describe('writing hint guidance', () => {
  it('uses the semantic Chinese labels requested for the three hint levels', () => {
    expect(getWritingHintGuidance(1).label).toBe('提示 1｜理解題目');
    expect(getWritingHintGuidance(2).label).toBe('提示 2｜整理內容');
    expect(getWritingHintGuidance(3).label).toBe('提示 3｜組織寫作');
  });

  it('keeps unknown legacy levels on a safe first-level fallback', () => {
    expect(normalizeWritingHintLevel(99)).toBe(1);
    expect(getWritingHintGuidance(99, 'en').label).toBe('Hint 99');
    expect(getWritingHintGuidance(4).label).toBe('提示 4');
  });

  it('reminds teachers not to provide a complete answer in level 3', () => {
    const guidance = getWritingHintGuidance(3);
    expect(guidance.description).toContain('不提供完整答案');
    expect(guidance.teacherPlaceholder).toContain('不得提供完整文章');
  });
});
