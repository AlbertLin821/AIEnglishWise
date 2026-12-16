import {
  buildPracticeRevisionPrompt,
  buildWritingTypeScoreInstructions,
  PRACTICE_REVISION_PROMPTS,
  PRACTICE_SCORE_PROMPTS,
} from './writing-prompts';

describe('general paragraph writing prompts', () => {
  it.each(['general_paragraph_writing', 'essay_writing'])('requires direct quotations for every %s criterion', type => {
    const fields = PRACTICE_SCORE_PROMPTS[type].split('\n').filter(line => line.startsWith('Evidence:'));
    expect(fields).toHaveLength(type === 'essay_writing' ? 8 : 5);
    for (const field of fields) expect(field).toContain('exact, contiguous excerpt');
  });
  it('provides dedicated revision and scoring prompts', () => {
    expect(PRACTICE_REVISION_PROMPTS.general_paragraph_writing).toContain(
      'single-paragraph English writing task',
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
    expect(revisionPrompt).toContain('Explain how volunteering benefits university students.');
    expect(revisionPrompt).toContain('Prioritize no more than three major areas for revision');
    expect(revisionPrompt).toContain('Revise the paragraph in your own words before requesting AI assessment.');
    expect(revisionPrompt).not.toContain('[WRITING TASK]');
    expect(revisionPrompt).not.toContain('[STUDENT PARAGRAPH]');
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

  it('provides dedicated multi-paragraph Essay Writing prompts', () => {
    expect(PRACTICE_REVISION_PROMPTS.essay_writing).toContain('three-paragraph English essay');
    expect(PRACTICE_REVISION_PROMPTS.essay_writing).toContain('Prioritize no more than four major areas for revision');
    expect(PRACTICE_SCORE_PROMPTS.essay_writing).toContain('English Essay Assessment');
    expect(PRACTICE_SCORE_PROMPTS.essay_writing).toContain('Maximum score: 40 points');
    expect(buildWritingTypeScoreInstructions()).toContain('type "essay_writing" (Essay Writing)');
  });

  it('keeps the instructor paragraph and essay rubrics isolated', () => {
    expect(PRACTICE_SCORE_PROMPTS.general_paragraph_writing).toContain('Maximum score: 25 points');
    expect(PRACTICE_SCORE_PROMPTS.general_paragraph_writing).not.toContain('Maximum score: 40 points');
    expect(PRACTICE_SCORE_PROMPTS.essay_writing).toContain('eight criteria');
    expect(PRACTICE_SCORE_PROMPTS.essay_writing).not.toContain('Maximum score: 25 points');
  });
});
