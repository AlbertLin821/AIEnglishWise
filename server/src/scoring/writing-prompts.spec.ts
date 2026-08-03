import {
  buildPracticeRevisionPrompt,
  buildWritingTypeScoreInstructions,
  PRACTICE_REVISION_PROMPTS,
  PRACTICE_SCORE_PROMPTS,
} from './writing-prompts';

describe('general paragraph writing prompts', () => {
  it('provides dedicated revision and scoring prompts', () => {
    expect(PRACTICE_REVISION_PROMPTS.general_paragraph_writing).toContain(
      "student's paragraph writing",
    );
    expect(PRACTICE_SCORE_PROMPTS.general_paragraph_writing).toContain(
      'Paragraph Writing Assessment',
    );
    expect(PRACTICE_SCORE_PROMPTS.general_paragraph_writing).not.toContain(
      'Academic Chart Description Assessment',
    );
  });

  it('routes general paragraph tasks through the dedicated prompts', () => {
    const revisionPrompt = buildPracticeRevisionPrompt({
      questionType: 'general_paragraph_writing',
      promptText: 'Explain how volunteering benefits university students.',
      studentAnswer: 'Volunteering helps students learn responsibility.',
    });
    const scoreInstructions = buildWritingTypeScoreInstructions();

    expect(revisionPrompt).toContain('Question type: general_paragraph_writing');
    expect(revisionPrompt).toContain('paragraph addresses the assigned prompt');
    expect(scoreInstructions).toContain(
      'type "general_paragraph_writing" (Paragraph Writing)',
    );
  });

  it('uses the task word-count guidance for chart scoring instead of 150 words', () => {
    const chartPrompt = PRACTICE_SCORE_PROMPTS.paragraph_writing;

    expect(chartPrompt).toContain('suggestedWordCount supplied in the item payload');
    expect(chartPrompt).not.toContain('at least 150 words');
    expect(chartPrompt).not.toContain('below 150 words');
  });
});
