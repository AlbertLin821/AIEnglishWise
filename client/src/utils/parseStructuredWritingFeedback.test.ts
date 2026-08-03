import { describe, expect, it } from 'vitest';
import { parseStructuredWritingFeedback } from './parseStructuredWritingFeedback';

const sampleFeedback = [
  'Student Answer:',
  "uh im NCYU MIS student, i dont know what this shit is.",
  '',
  'Score: 0 / 5',
  '',
  'CEFR = Below A1',
  '',
  'Feedback 評語:',
  '',
  '1. Organization',
  '- The paragraph lacks a clear topic sentence.',
  '段落缺乏清楚的主題句。',
  '',
  '2. Specific mistakes',
  '- "shit" is inappropriate in academic writing.',
  '「shit」不適合用在學術寫作中。',
].join('\n');

const tcCcSample = [
  'Academic Chart Description Assessment',
  'CEFR Level: B1',
  'Overall Writing Score: 3 / 5',
  '',
  'Dimension Scores',
  'Task Completion (TC): 3 / 5',
  'Coherence and Cohesion (CC): 3 / 5',
  'Lexical Resource (LR): 3 / 5',
  'Grammatical Range and Accuracy (GRA): 3 / 5',
  '',
  'Revision Suggestions',
  'Task Completion (TC)',
  'Add a clear overview of the main trend.',
  '請補上主要趨勢的總覽。',
  '',
  'Coherence and Cohesion (CC)',
  'Group related data instead of listing values one by one.',
  '請將相關數據分組，不要逐一羅列。',
  '',
  'Lexical Resource (LR)',
  'Replace <u>very big increase</u> → a significant increase',
  '請將 <u>very big increase</u> 改為 a significant increase。',
  '',
  'Grammatical Range and Accuracy (GRA)',
  'Fix subject-verb agreement in the second sentence.',
  '請修正第二句的主詞動詞一致。',
].join('\n');

describe('parseStructuredWritingFeedback', () => {
  it('parses legacy writing feedback into score metadata and sections', () => {
    const parsed = parseStructuredWritingFeedback(sampleFeedback);
    expect(parsed).not.toBeNull();
    expect(parsed?.quotedAnswer).toContain('NCYU MIS student');
    expect(parsed?.scoreLine).toBe('0 / 5');
    expect(parsed?.cefrLevel).toBe('Below A1');
    expect(parsed?.sections).toHaveLength(2);
    expect(parsed?.sections[0]?.title).toBe('Organization');
    expect(parsed?.sections[1]?.title).toBe('Specific mistakes');
  });

  it('parses TC/CC/LR/GRA assessment feedback', () => {
    const parsed = parseStructuredWritingFeedback(tcCcSample);
    expect(parsed).not.toBeNull();
    expect(parsed?.cefrLevel).toBe('B1');
    expect(parsed?.scoreLine).toBe('3 / 5');
    expect(parsed?.sections).toHaveLength(4);
    expect(parsed?.sections[0]?.title).toMatch(/Task Completion/i);
    expect(parsed?.sections[3]?.title).toMatch(/Grammatical Range/i);
  });

  it('returns null for unstructured feedback', () => {
    expect(parseStructuredWritingFeedback('Simple feedback without structure.')).toBeNull();
  });
});
