import { describe, expect, it } from 'vitest';
import {
  formatBilingualAiFeedback,
  stripEmbeddedOverallFeedback,
  stripPromptPlaceholders,
} from './aiFeedbackLocale';

describe('stripEmbeddedOverallFeedback', () => {
  it('removes whole-exam summary accidentally embedded in single-answer feedback', () => {
    const feedback = [
      'Q2: specify / detail',
      '',
      'Score: 0/20',
      '',
      'Summary',
      '',
      'Total Score: 0 / 100',
      '',
      'Overall Feedback:',
      'The whole exam feedback should not be shown here.',
    ].join('\n');

    expect(stripEmbeddedOverallFeedback(feedback)).toBe('Q2: specify / detail\n\nScore: 0/20');
  });

  it('keeps underline markup for the renderer', () => {
    expect(formatBilingualAiFeedback('Marked Sentence:\n<u>Teacher</u> resolved it.')).toContain(
      '<u>Teacher</u>',
    );
  });

  it('removes leaked prompt placeholders with or without brackets', () => {
    expect(
      stripPromptPlaceholders(
        'Problem:\n用繁體中文說明具體問題，並直接告訴學生應如何修改。\n請使用完整句子。',
      ),
    ).toBe('Problem:\n請使用完整句子。');
    expect(
      formatBilingualAiFeedback(
        'Problem:\n[用繁體中文說明具體問題，並直接告訴學生應如何修改。]\n請使用完整句子。',
      ),
    ).toBe('Problem:\n請使用完整句子。');
  });
});
