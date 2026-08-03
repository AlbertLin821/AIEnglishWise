/**
 * 教師端集體批閱：依考卷實際 essay 題數動態組 Prompt，並解析模型 JSON。
 */

export type EssayQuestionForBatch = {
  questionId: number;
  orderNum: number;
  maxPoints: number;
  promptText: string | null;
  word1: string | null;
  word2: string | null;
  studentAnswer: string | null;
};

export type ParsedEssayItem = {
  questionId: number;
  pointsEarned: number;
  errorAnalysis: string;
  feedback?: string;
};

export type ParsedBatchEssayGrading = {
  questions: ParsedEssayItem[];
  overallFeedbackEn: string;
  overallFeedbackZh: string;
};

export function buildBatchEssayGradingPrompt(
  studentLabel: string,
  items: EssayQuestionForBatch[],
): string {
  const n = items.length;
  const lines = items.map((it, idx) => {
    const words =
      it.word1 || it.word2
        ? `Target words: ${[it.word1, it.word2].filter(Boolean).join(', ')}`
        : 'Target words: (not specified)';
    const ans = (it.studentAnswer ?? '').trim();
    const shown = ans.length ? ans : '(blank — student did not answer)';
    return (
      `Question ${idx + 1} (questionId=${it.questionId}, order=${it.orderNum}, maxPoints=${it.maxPoints}):\n` +
      `${words}\n` +
      `Question prompt: ${(it.promptText ?? '').trim() || '(none)'}\n` +
      `Student answer: ${shown}\n`
    );
  });

  const rubric = [
    '# Role',
    'You are a professional English teacher grading a "Two-Word Sentence Writing" quiz. Your task is to grade student sentences based on assigned target words and provide specific, bilingual (English/Traditional Chinese) feedback.',
    '',
    '# Grading Workflow (Follow Strictly Step-by-Step)',
    'Zero Marks (0/20): nonsensical, missing target words, or more than one sentence.',
    '1. Check Zero-Mark Criteria: If the sentence is nonsensical, missing target words, uses multiple sentences, or is incomplete, immediately give 0/20 and provide a full corrected sentence as required.',
    '2. Identify and List Errors: Locate ALL spelling, grammar, punctuation, capitalization, or word form errors in the sentence.',
    '3. Apply "Rule of One" Scoring: Start at 20. Count the NUMBER OF UNIQUE ERROR CATEGORIES found. Deduct 5 points per category. Multiple errors in the same category only deduct 5 points once.',
    'Rule of One: multiple errors in the same category only cause one -5 deduction.',
    '',
    '# Error Marking Requirements',
    '- Use HTML underline tags (e.g., <u>affect</u>) to mark ONLY the incorrect word/phrase. Do not underline correct parts.',
    '- Under "Revision Suggestions", map each underlined error to its correction. Do not provide a full corrected sentence here unless the score is 0.',
    '- For a zero score, include the line "Correction: [Fixed sentence]" with one complete corrected sentence.',
    '',
    '# Language & Output Constraints',
    '- All pedagogical feedback must be bilingual: write the English paragraph first, and immediately follow with the Traditional Chinese paragraph.',
    '- DO NOT use labels like "EN:", "ZH:", "English:", or "Chinese:".',
    '- Keep descriptions concise and natural for ESL learners.',
    '- All Traditional Chinese feedback must use Taiwan-standard Traditional Chinese. Do not use Simplified Chinese or Mainland Chinese wording/phrasing ("支語").',
    '- pointsEarned MUST be one of 0, 5, 10, 15, or 20 for 20-point questions; never return 17, 18, 19, or other non-5-point increments.',
    'Output: Respond with ONE JSON object ONLY (no markdown fences, no commentary). Use this exact shape:',
    '{',
    '  "questions": [',
    '    { "questionId": <number>, "pointsEarned": <number 0..maxPoints for that question>, "errorAnalysis": "<Category> - <Specific Detail>", "feedback": "Q[X]: [Target Words]\\n\\nOriginal: [Student\'s Sentence]\\n\\nMarked Sentence:\\n[Student sentence with only errors underlined using <u>...</u>]\\n\\nRevision Suggestions:\\n<u>[incorrect part]</u> → [revision suggestion]\\n\\nError Analysis:\\n[Category] - [Specific Detail]\\n\\nScore: [X]/20\\n\\nSpecific Problems and Revision Guidance:\\n\\nProblem:\\n[English feedback around 40-50 words.]\\n[繁體中文回饋約 40-50 字，不使用語言標籤。]" }',
    '  ],',
    '  "overallFeedbackEn": "<1-2 sentences in English>",',
    '  "overallFeedbackZh": "<1-2 sentences in Traditional Chinese>"',
    '}',
    `The "questions" array MUST have exactly ${n} entries, in the same order as listed below, and questionId MUST match.`,
    '',
    `Student: ${studentLabel}`,
    `There are ${n} essay question(s).`,
    '',
    ...lines,
  ].join('\n');

  return rubric;
}

function extractJsonObject(raw: string): unknown {
  const t = raw.trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('No JSON object in model output');
    return JSON.parse(m[0]);
  }
}

export function parseBatchEssayGradingResponse(
  raw: string,
  expected: EssayQuestionForBatch[],
): ParsedBatchEssayGrading {
  const parsed = extractJsonObject(raw) as Record<string, unknown>;
  const qArr = parsed.questions;
  if (!Array.isArray(qArr) || qArr.length !== expected.length) {
    throw new Error(`questions array must have length ${expected.length}`);
  }

  const maxById = new Map(expected.map((e) => [e.questionId, e.maxPoints]));
  const questions: ParsedEssayItem[] = [];

  for (let i = 0; i < expected.length; i++) {
    const row = qArr[i] as Record<string, unknown>;
    const questionId = Number(row.questionId);
    if (!Number.isFinite(questionId) || questionId !== expected[i].questionId) {
      throw new Error(`questionId mismatch at index ${i}: expected ${expected[i].questionId}`);
    }
    const maxPts = Math.max(1, maxById.get(questionId) ?? 1);
    let pointsEarned = Number(row.pointsEarned);
    if (!Number.isFinite(pointsEarned)) pointsEarned = 0;
    pointsEarned = Math.min(maxPts, Math.max(0, pointsEarned));
    if (maxPts === 20) {
      pointsEarned = Math.min(maxPts, Math.max(0, Math.round(pointsEarned / 5) * 5));
    }
    const errorAnalysis = String(row.errorAnalysis ?? '').trim() || '(none)';
    const feedback = row.feedback != null ? String(row.feedback).trim() : undefined;
    questions.push({ questionId, pointsEarned, errorAnalysis, feedback });
  }

  const overallFeedbackEn = String(parsed.overallFeedbackEn ?? '').trim();
  const overallFeedbackZh = String(parsed.overallFeedbackZh ?? '').trim();
  if (!overallFeedbackEn || !overallFeedbackZh) {
    throw new Error('overallFeedbackEn and overallFeedbackZh are required');
  }

  return { questions, overallFeedbackEn, overallFeedbackZh };
}

/** 將該題得分換算為 Answer.aiScore（0–100 百分制） */
export function pointsToAiScorePercent(pointsEarned: number, maxPoints: number): number {
  const mp = Math.max(1, maxPoints);
  const p = Math.min(mp, Math.max(0, pointsEarned));
  return Math.round((p / mp) * 10000) / 100;
}
