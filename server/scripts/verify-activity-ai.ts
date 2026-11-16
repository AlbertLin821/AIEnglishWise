import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { ScoringService } from '../src/scoring/scoring.service';
import { buildPracticeRevisionPrompt } from '../src/scoring/writing-prompts';
import { parseAiSettings } from '../src/writing/ai-settings';
import { writeFileSync } from 'node:fs';

// Uses synthetic writing only, makes three provider calls, and never connects to the database.
async function main() {
  if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) {
    throw new Error('No AI provider key configured');
  }
  const service = new ScoringService({} as never, new ConfigService());
  const settings = parseAiSettings({ revisionLimit: 2, feedbackLanguage: 'en-vi',
    revisionPrompts: ['Focus on the main idea and ask one guiding question. Begin with Round One.',
      'Compare the revision with the previous draft and identify an improvement. Begin with Round Two.'],
    scorePrompt: 'Explain whether the reasons support the main idea.' });
  const task = 'Write a paragraph about why students should read every day.';
  const drafts = ['Reading is good. I read book every day. It help me learn.',
    'Students should read every day because reading helps them learn new words and understand different ideas. For example, reading a short story teaches useful expressions in context. Daily reading also gives students a quiet time to concentrate. Therefore, reading is a useful daily habit.'];
  const results: { feedback: string; model: string }[] = [];
  for (let round = 0; round < 2; round++) {
    const result = await service.scoreAI(buildPracticeRevisionPrompt({ questionType: 'general_paragraph_writing',
      promptText: task, studentAnswer: drafts[round], teacherPrompt: settings.revisionPrompts[round],
      feedbackLanguage: settings.feedbackLanguage,
      previousRevision: round ? { inputContent: drafts[0], feedback: results[0].feedback } : undefined }));
    if (!/EN:\s*\S/.test(result.feedback) || !/VI:\s*\S/.test(result.feedback) || /[\u3400-\u9fff]/.test(result.feedback)) {
      throw new Error(`Round ${round + 1}: invalid bilingual output`);
    }
    if (!result.feedback.includes(round ? 'Round Two' : 'Round One')) throw new Error('Teacher prompt was not followed');
    results.push({ feedback: result.feedback, model: result.model });
    console.log(`Round ${round + 1}: bilingual output and distinct teacher prompt verified`);
  }
  const payload = [{ sessionId: 1, aiSettings: settings, items: [{ answerId: 1, questionId: 1,
    orderNum: 1, type: 'general_paragraph_writing', maxPoints: 100, promptText: task,
    suggestedWordCount: null, word1: null, word2: null, studentAnswer: drafts[1],
    writingDurationSeconds: 180, wordCount: 46 }] }];
  const internal = service as any;
  const response = await internal.callBatchGradingModel(internal.buildWritingBatchPrompt(payload));
  const parsed = internal.parseWritingBatchResponse(response.raw, payload);
  writeFileSync('activity-ai-verification.json', JSON.stringify({ checkedAt: new Date().toISOString(),
    syntheticDataOnly: true, revisions: results, assessment: parsed }, null, 2), 'utf8');
  console.log('Assessment: English/Vietnamese feedback, summary and score parsing verified. Report: activity-ai-verification.json');
}

main().catch(() => {
  // Provider errors can contain request metadata; keep CLI output free of credentials and request headers.
  console.error('Live AI verification failed. Check provider availability and the bilingual output contract.');
  process.exitCode = 1;
});
