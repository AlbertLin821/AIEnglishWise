import { describe, expect, it } from 'vitest';
import {
  defaultSuggestedWordCount,
  isWritingQuestionType,
  writingPlaceholderI18nKey,
  writingTypeLabel,
} from './writingQuestionMeta';

describe('general paragraph writing metadata', () => {
  it('recognizes Chinese writing without an English word-count default', () => {
    expect(isWritingQuestionType('chinese_writing')).toBe(true);
    expect(writingTypeLabel('chinese_writing', 'zh')).toBe('中文寫作');
    expect(defaultSuggestedWordCount('chinese_writing')).toBeNull();
  });
  it('exposes paragraph writing as a distinct writing question type', () => {
    expect(isWritingQuestionType('general_paragraph_writing')).toBe(true);
    expect(writingTypeLabel('general_paragraph_writing', 'zh')).toBe('段落寫作');
    expect(writingTypeLabel('general_paragraph_writing', 'en')).toBe('Paragraph Writing');
  });

  it('keeps paragraph writing separate from chart description', () => {
    expect(defaultSuggestedWordCount('general_paragraph_writing')).toBe('500');
    expect(writingPlaceholderI18nKey('general_paragraph_writing')).toBe('exam.paragraphPlaceholder');
    expect(writingTypeLabel('paragraph_writing', 'zh')).toBe('圖表描述題');
  });

  it('exposes Essay Writing as a separate long-form question type', () => {
    expect(isWritingQuestionType('essay_writing')).toBe(true);
    expect(writingTypeLabel('essay_writing', 'zh')).toBe('英文作文');
    expect(writingTypeLabel('essay_writing', 'en')).toBe('Essay Writing');
    expect(defaultSuggestedWordCount('essay_writing')).toBe('500');
    expect(writingPlaceholderI18nKey('essay_writing')).toBe('exam.essayWritingPlaceholder');
  });
});
