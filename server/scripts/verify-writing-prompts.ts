/**
 * Live verification: call the configured AI with each writing prompt and
 * assert JSON + human-readable feedback shape.
 *
 * Usage (from server/):
 *   npx ts-node -r dotenv/config scripts/verify-writing-prompts.ts
 */
import OpenAI from 'openai';
import {
  buildPracticeRevisionPrompt,
  PRACTICE_SCORE_PROMPTS,
} from '../src/scoring/writing-prompts';
import { normalizeRubricSubscores } from '../src/writing/writing-text-diff.util';

type CheckResult = {
  name: string;
  ok: boolean;
  errors: string[];
  preview: string;
};

const MODEL = process.env.AI_MODEL && /^(gpt-|o\d)/i.test(process.env.AI_MODEL)
  ? process.env.AI_MODEL
  : 'gpt-4o';

const SAMPLES = {
  essay: {
    questionType: 'essay',
    promptText: 'Write one sentence using both target words.',
    studentAnswer: 'The weather affect my mood every days.',
    word1: 'affect',
    word2: 'mood',
  },
  general_paragraph_writing: {
    questionType: 'general_paragraph_writing',
    promptText:
      'Write a paragraph explaining whether university students should have part-time jobs. Support your opinion with reasons and examples.',
    studentAnswer:
      'I think university students should have part-time jobs because they can learn responsibility and manage money. For example, working a few hours each week help students understand the value of time.',
  },
  essay_writing: {
    questionType: 'essay_writing',
    promptText:
      'Write an essay discussing whether universities should require community service. Support your thesis with reasons and examples.',
    studentAnswer:
      'Universities should require community service because students can learn responsibility. It also helps local communities. However, schools should offer several choices so students can select meaningful work.',
  },
  paragraph_writing: {
    questionType: 'paragraph_writing',
    promptText:
      'The chart shows average monthly rainfall (mm) in City A from Jan to Jun: 40, 35, 60, 80, 120, 150. Write an academic chart description.',
    studentAnswer:
      'The chart show rainfall in City A. It go up from January to June. In June it is very high. There is increase.',
  },
  email_writing: {
    questionType: 'email_writing',
    promptText:
      'Write an email to your professor asking for a deadline extension for an assignment. Be polite and give a clear reason.',
    studentAnswer:
      'Hi teacher, I want you change my deadline because I am busy. Please do it. Thanks.',
  },
  academic_discussion: {
    questionType: 'academic_discussion',
    promptText:
      "Professor: Do university students benefit more from online courses or in-person classes? Discuss your position with reasons.",
    studentAnswer:
      'I think online courses are better. Students can learn at home. It is convenient. That is why I choose online.',
  },
} as const;

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = String(raw || '').trim();
  if (!trimmed) throw new Error('Empty AI response');
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new Error(`No JSON object in AI response: ${trimmed.slice(0, 200)}`);
    }
    return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
  }
}

function hasAllDimensions(text: string): string[] {
  const missing: string[] = [];
  for (const label of [
    'Task Completion (TC)',
    'Coherence and Cohesion (CC)',
    'Lexical Resource (LR)',
    'Grammatical Range and Accuracy (GRA)',
  ]) {
    if (!text.includes(label)) missing.push(label);
  }
  return missing;
}

function checkRevisionFeedback(feedback: string): string[] {
  const errors: string[] = [];
  if (!/AI Revision Feedback/i.test(feedback)) {
    errors.push('missing "AI Revision Feedback" header');
  }
  errors.push(...hasAllDimensions(feedback).map((d) => `missing dimension ${d}`));
  if (/CEFR Level:/i.test(feedback) || /Overall Writing Score:/i.test(feedback)) {
    errors.push('revision feedback must not include CEFR/score');
  }
  if (/Score:\s*\d/i.test(feedback) && /\/\s*5/i.test(feedback)) {
    errors.push('revision feedback must not include 0-5 score line');
  }
  if (!/Example:/i.test(feedback)) {
    errors.push('missing Example lines');
  }
  return errors;
}

function checkEssayScoreFeedback(feedback: string): string[] {
  const errors: string[] = [];
  if (!/Marked Sentence:/i.test(feedback)) errors.push('missing Marked Sentence');
  if (!/Revision Suggestions:/i.test(feedback)) errors.push('missing Revision Suggestions');
  if (!/Error Analysis:/i.test(feedback)) errors.push('missing Error Analysis');
  if (!/Score:\s*\d+(?:\.\d+)?\s*\/\s*20/i.test(feedback)) errors.push('missing Score: X/20');
  return errors;
}

function checkDimensionScoreFeedback(feedback: string, titleHint: string): string[] {
  const errors: string[] = [];
  if (!new RegExp(titleHint, 'i').test(feedback)) {
    errors.push(`missing assessment title containing "${titleHint}"`);
  }
  if (!/CEFR Level:/i.test(feedback)) errors.push('missing CEFR Level');
  if (!/Overall Writing Score:/i.test(feedback)) errors.push('missing Overall Writing Score');
  if (!/Dimension Scores/i.test(feedback)) errors.push('missing Dimension Scores');
  if (!/Revision Suggestions/i.test(feedback)) errors.push('missing Revision Suggestions');
  errors.push(...hasAllDimensions(feedback).map((d) => `missing dimension ${d}`));
  return errors;
}

async function callOpenAiJson(
  client: OpenAI,
  prompt: string,
  maxTokens: number,
): Promise<Record<string, unknown>> {
  const response = await client.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    response_format: { type: 'json_object' },
    temperature: 0.2,
    max_completion_tokens: maxTokens,
  } as never);
  const content = response.choices[0]?.message?.content || '';
  return extractJsonObject(content);
}

function buildSingleItemScorePrompt(
  type: keyof typeof SAMPLES,
  sample: (typeof SAMPLES)[keyof typeof SAMPLES],
): string {
  const typePrompt = PRACTICE_SCORE_PROMPTS[type];
  const essayWords =
    type === 'essay' && 'word1' in sample && 'word2' in sample
      ? [sample.word1, sample.word2]
      : [];
  const targetWords = essayWords.filter(Boolean);
  const payload = {
    sessions: [
      {
        sessionId: 1,
        items: [
          {
            answerId: 101,
            questionId: 201,
            orderNum: 1,
            questionType: type,
            maxPoints: type === 'essay' ? 20 : 100,
            targetWords,
            writingDurationSeconds: 300,
            wordCount: String(sample.studentAnswer).trim().split(/\s+/).length,
            prompt: sample.promptText,
            studentAnswer: sample.studentAnswer,
          },
        ],
      },
    ],
  };

  return `You are an English writing evaluator. Grade ONE writing item and return valid JSON only.

${typePrompt}

Critical rules:
- Return valid JSON only. No markdown fences.
- All Traditional Chinese must be Taiwan-standard Traditional Chinese (no Mainland wording/"支語").
- For essay: writingScore, cefrLevel, and rubricSubscores must be null.
- For other types: return writingScore 0-5, cefrLevel, and rubricSubscores with taskCompletion, coherenceCohesion, lexicalResource, grammaticalRangeAccuracy.

Output JSON shape:
{
  "sessions": [
    {
      "sessionId": 1,
      "overallFeedbackEn": "<1-2 English sentences>",
      "overallFeedbackZh": "<1-2 Traditional Chinese sentences>",
      "items": [
        {
          "answerId": 101,
          "questionId": 201,
          "aiScore": <number 0..100>,
          "aiFeedback": "<exact feedback format for this type>",
          "writingScore": <number 0..5 or null>,
          "cefrLevel": "<string or null>",
          "rubricSubscores": {
            "taskCompletion": <number 0..5 or null>,
            "coherenceCohesion": <number 0..5 or null>,
            "lexicalResource": <number 0..5 or null>,
            "grammaticalRangeAccuracy": <number 0..5 or null>
          }
        }
      ]
    }
  ]
}

Submitted writing sessions:
${JSON.stringify(payload, null, 2)}`;
}

async function verifyRevision(
  client: OpenAI,
  type: keyof typeof SAMPLES,
): Promise<CheckResult> {
  const sample = SAMPLES[type];
  const prompt = buildPracticeRevisionPrompt(sample);
  const parsed = await callOpenAiJson(client, prompt, 2500);
  const feedback = String(parsed.feedback ?? '').trim();
  const errors = feedback ? checkRevisionFeedback(feedback) : ['missing feedback string'];
  return {
    name: `revision:${type}`,
    ok: errors.length === 0,
    errors,
    preview: feedback.slice(0, 280).replace(/\s+/g, ' '),
  };
}

async function verifyScore(
  client: OpenAI,
  type: keyof typeof SAMPLES,
): Promise<CheckResult> {
  const sample = SAMPLES[type];
  const prompt = buildSingleItemScorePrompt(type, sample);
  const parsed = await callOpenAiJson(client, prompt, 4000);
  const sessions = parsed.sessions;
  const errors: string[] = [];
  if (!Array.isArray(sessions) || sessions.length !== 1) {
    errors.push('sessions must be array of length 1');
  }
  const item = (sessions as Record<string, unknown>[])?.[0]?.items as
    | Record<string, unknown>[]
    | undefined;
  const row = item?.[0];
  if (!row) {
    errors.push('missing items[0]');
    return { name: `score:${type}`, ok: false, errors, preview: '' };
  }
  if (Number(row.answerId) !== 101 || Number(row.questionId) !== 201) {
    errors.push('answerId/questionId mismatch');
  }
  const aiScore = Number(row.aiScore);
  if (!Number.isFinite(aiScore) || aiScore < 0 || aiScore > 100) {
    errors.push(`invalid aiScore=${row.aiScore}`);
  }
  const feedback = String(row.aiFeedback ?? '').trim();
  if (!feedback) errors.push('missing aiFeedback');

  if (type === 'essay') {
    errors.push(...checkEssayScoreFeedback(feedback));
    if (row.writingScore != null) errors.push('essay writingScore must be null');
    if (row.cefrLevel != null) errors.push('essay cefrLevel must be null');
  } else {
    const titleHint =
      type === 'general_paragraph_writing'
        ? 'Paragraph Writing Assessment'
        : type === 'essay_writing'
          ? 'Essay Writing Assessment'
        : type === 'paragraph_writing'
        ? 'Academic Chart'
        : type === 'email_writing'
          ? 'Email Writing Assessment'
          : 'Academic Discussion';
    errors.push(...checkDimensionScoreFeedback(feedback, titleHint));
    const writingScore = Number(row.writingScore);
    if (!Number.isFinite(writingScore) || writingScore < 0 || writingScore > 5) {
      errors.push(`invalid writingScore=${row.writingScore}`);
    }
    if (!String(row.cefrLevel ?? '').trim()) errors.push('missing cefrLevel');
    const rubric = normalizeRubricSubscores(row.rubricSubscores);
    if (!rubric) {
      errors.push('rubricSubscores missing/unparseable');
    } else {
      for (const key of [
        'taskCompletion',
        'coherenceCohesion',
        'lexicalResource',
        'grammaticalRangeAccuracy',
      ] as const) {
        if (rubric[key] == null) errors.push(`rubric.${key} is null`);
      }
    }
  }

  return {
    name: `score:${type}`,
    ok: errors.length === 0,
    errors,
    preview: feedback.slice(0, 280).replace(/\s+/g, ' '),
  };
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('OPENAI_API_KEY is missing; cannot run live verification.');
    process.exit(1);
  }
  const client = new OpenAI({ apiKey });
  console.log(`Using model: ${MODEL}`);

  const types = Object.keys(SAMPLES) as (keyof typeof SAMPLES)[];
  const results: CheckResult[] = [];

  for (const type of types) {
    process.stdout.write(`revision:${type} ... `);
    try {
      const result = await verifyRevision(client, type);
      results.push(result);
      console.log(result.ok ? 'OK' : `FAIL (${result.errors.join('; ')})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({
        name: `revision:${type}`,
        ok: false,
        errors: [message],
        preview: '',
      });
      console.log(`FAIL (${message.slice(0, 160)})`);
    }
  }

  for (const type of types) {
    process.stdout.write(`score:${type} ... `);
    try {
      const result = await verifyScore(client, type);
      results.push(result);
      console.log(result.ok ? 'OK' : `FAIL (${result.errors.join('; ')})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({
        name: `score:${type}`,
        ok: false,
        errors: [message],
        preview: '',
      });
      console.log(`FAIL (${message.slice(0, 160)})`);
    }
  }

  console.log('\n=== Summary ===');
  for (const result of results) {
    console.log(
      `${result.ok ? 'PASS' : 'FAIL'} ${result.name}` +
        (result.errors.length ? ` | ${result.errors.join(' | ')}` : ''),
    );
    if (result.preview) console.log(`  preview: ${result.preview}`);
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
