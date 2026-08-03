"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildBatchEssayGradingPrompt = buildBatchEssayGradingPrompt;
exports.parseBatchEssayGradingResponse = parseBatchEssayGradingResponse;
exports.pointsToAiScorePercent = pointsToAiScorePercent;
function buildBatchEssayGradingPrompt(studentLabel, items) {
    const n = items.length;
    const lines = items.map((it, idx) => {
        const words = it.word1 || it.word2
            ? `Target words: ${[it.word1, it.word2].filter(Boolean).join(', ')}`
            : 'Target words: (not specified)';
        const ans = (it.studentAnswer ?? '').trim();
        const shown = ans.length ? ans : '(blank — student did not answer)';
        return (`Question ${idx + 1} (questionId=${it.questionId}, order=${it.orderNum}, maxPoints=${it.maxPoints}):\n` +
            `${words}\n` +
            `Question prompt: ${(it.promptText ?? '').trim() || '(none)'}\n` +
            `Student answer: ${shown}\n`);
    });
    const rubric = [
        'Role: Professional English Teacher grading a "Two-Word Sentence Writing" quiz.',
        'Grading Rules:',
        '1. The student must use the target words (if any) in exactly one coherent sentence; word forms may change and the words may appear in any order.',
        '2. Zero Marks (0/20): nonsensical, missing target words, or more than one sentence.',
        '3. Scoring Logic: base 20 points per question.',
        '4. Deductions: deduct 5 marks per unique error category only once each: Grammar, Spelling, Punctuation, Capitalization.',
        '5. Rule of One: multiple errors in the same category only cause one -5 deduction.',
        '6. Keep the feedback section concise at about 30-50 words total in combined EN/ZH.',
        'Output: Respond with ONE JSON object ONLY (no markdown fences, no commentary). Use this exact shape:',
        '{',
        '  "questions": [',
        '    { "questionId": <number>, "pointsEarned": <number 0..maxPoints for that question>, "errorAnalysis": "<Category> - <Specific Detail>", "feedback": "Q[X]: [Target Words]\\nOriginal: [Student\'s Sentence]\\nError Analysis: [Category] - [Specific Detail]\\nScore: [X]/20\\nFeedback:\\nCorrection: [Fixed sentence]\\nExplanation: [Brief EN/ZH explanation]\\nExample: [One model sentence]" }',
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
function extractJsonObject(raw) {
    const t = raw.trim();
    try {
        return JSON.parse(t);
    }
    catch {
        const m = t.match(/\{[\s\S]*\}/);
        if (!m)
            throw new Error('No JSON object in model output');
        return JSON.parse(m[0]);
    }
}
function parseBatchEssayGradingResponse(raw, expected) {
    const parsed = extractJsonObject(raw);
    const qArr = parsed.questions;
    if (!Array.isArray(qArr) || qArr.length !== expected.length) {
        throw new Error(`questions array must have length ${expected.length}`);
    }
    const maxById = new Map(expected.map((e) => [e.questionId, e.maxPoints]));
    const questions = [];
    for (let i = 0; i < expected.length; i++) {
        const row = qArr[i];
        const questionId = Number(row.questionId);
        if (!Number.isFinite(questionId) || questionId !== expected[i].questionId) {
            throw new Error(`questionId mismatch at index ${i}: expected ${expected[i].questionId}`);
        }
        const maxPts = Math.max(1, maxById.get(questionId) ?? 1);
        let pointsEarned = Number(row.pointsEarned);
        if (!Number.isFinite(pointsEarned))
            pointsEarned = 0;
        pointsEarned = Math.min(maxPts, Math.max(0, pointsEarned));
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
function pointsToAiScorePercent(pointsEarned, maxPoints) {
    const mp = Math.max(1, maxPoints);
    const p = Math.min(mp, Math.max(0, pointsEarned));
    return Math.round((p / mp) * 10000) / 100;
}
//# sourceMappingURL=batch-essay-grading.util.js.map