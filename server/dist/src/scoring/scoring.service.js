"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var ScoringService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScoringService = void 0;
exports.classifyAiScoringError = classifyAiScoringError;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const prisma_service_1 = require("../prisma/prisma.service");
const openai_1 = __importDefault(require("openai"));
const genai_1 = require("@google/genai");
const access_1 = require("../auth/access");
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o';
const MAX_AI_REQUESTS_PER_MINUTE = 15;
const MAX_WRITING_QUEUE_RETRIES = 3;
const MAX_WRITING_SESSIONS_PER_BATCH = 5;
const WRITING_BATCH_WAIT_MS = 8_000;
const MAX_WRITING_BATCH_ESTIMATED_CHARS = 24_000;
const AI_QUEUE_VIEWER_EMAIL = 'albertlin94821@gmail.com';
const WRITING_QUESTION_TYPES = ['essay', 'paragraph_writing'];
function classifyAiScoringError(err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/429|RESOURCE_EXHAUSTED|quota|rate|limit: 0|too many requests/i.test(msg)) {
        return 'rate_limit';
    }
    if (/500|502|503|504|INTERNAL|UNAVAILABLE|high demand|try again later/i.test(msg)) {
        return 'provider';
    }
    return 'other';
}
let ScoringService = ScoringService_1 = class ScoringService {
    prisma;
    config;
    logger = new common_1.Logger(ScoringService_1.name);
    openai = null;
    gemini = null;
    writingJobs = [];
    writingJobsBySession = new Map();
    writingJobsInFlight = new Set();
    writingQueueTimer = null;
    writingPumpActive = false;
    writingMinuteBucket = 0;
    writingRequestsStartedThisMinute = 0;
    constructor(prisma, config) {
        this.prisma = prisma;
        this.config = config;
        const openaiKey = this.config.get('OPENAI_API_KEY');
        const geminiKey = this.config.get('GEMINI_API_KEY');
        if (openaiKey) {
            this.openai = new openai_1.default({ apiKey: openaiKey });
        }
        if (geminiKey) {
            this.gemini = new genai_1.GoogleGenAI({ apiKey: geminiKey });
        }
    }
    async onModuleInit() {
        await this.recoverPersistedWritingQueue();
    }
    async recoverPersistedWritingQueue() {
        const sessions = await this.prisma.examSession.findMany({
            where: {
                answers: {
                    some: {
                        aiModel: { in: ['ai_queued', 'ai_grading'] },
                    },
                },
            },
            include: {
                answers: {
                    where: {
                        aiModel: { in: ['ai_queued', 'ai_grading'] },
                    },
                    select: {
                        id: true,
                        content: true,
                        question: { select: { content: true } },
                    },
                },
            },
            orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
        });
        for (const session of sessions) {
            const answerIds = session.answers.map((answer) => answer.id);
            if (answerIds.length === 0)
                continue;
            await this.markWritingAnswersQueued(answerIds, 0);
            this.upsertWritingQueueJob(session.id, answerIds, this.estimateWritingJobChars(session.answers.map((answer) => ({
                promptText: answer.question.content,
                content: answer.content,
            }))));
        }
        if (sessions.length > 0) {
            this.logger.warn(`Recovered ${sessions.length} persisted AI writing queue session(s) after restart.`);
            void this.pumpWritingQueue();
        }
    }
    resolveGeminiModel() {
        return this.config.get('GEMINI_MODEL', DEFAULT_GEMINI_MODEL);
    }
    resolveOpenAiModel() {
        const configured = this.config.get('AI_MODEL');
        if (configured && /^(gpt-|o\d)/i.test(configured)) {
            return configured;
        }
        return DEFAULT_OPENAI_MODEL;
    }
    resolvePrimaryAiProvider() {
        const configured = this.config.get('AI_MODEL');
        if (configured) {
            return /^(gpt-|o\d)/i.test(configured) ? 'openai' : 'gemini';
        }
        if (this.openai) {
            return 'openai';
        }
        if (this.gemini) {
            return 'gemini';
        }
        return 'openai';
    }
    getCurrentMinuteBucket() {
        return Math.floor(Date.now() / 60_000);
    }
    resetWritingMinuteBucketIfNeeded() {
        const bucket = this.getCurrentMinuteBucket();
        if (this.writingMinuteBucket !== bucket) {
            this.writingMinuteBucket = bucket;
            this.writingRequestsStartedThisMinute = 0;
        }
    }
    msUntilNextMinute() {
        const now = Date.now();
        return Math.max(1_000, 60_000 - (now % 60_000) + 250);
    }
    scheduleWritingPump(delayMs) {
        if (this.writingQueueTimer) {
            return;
        }
        this.writingQueueTimer = setTimeout(() => {
            this.writingQueueTimer = null;
            void this.pumpWritingQueue();
        }, delayMs);
    }
    estimateWritingJobChars(items) {
        return items.reduce((sum, item) => {
            return (sum +
                String(item.promptText ?? '').length +
                String(item.content ?? '').length +
                250);
        }, 0);
    }
    async markWritingAnswersQueued(answerIds, attempts) {
        const feedback = attempts > 0
            ? 'AI 服務暫時忙碌，已重新排入佇列，系統將於下一分鐘繼續批改。'
            : `已進入 AI 批改佇列，系統會依每分鐘 ${MAX_AI_REQUESTS_PER_MINUTE} 筆上限分批送出。`;
        await this.prisma.answer.updateMany({
            where: { id: { in: answerIds } },
            data: {
                aiScore: null,
                aiFeedback: feedback,
                aiModel: 'ai_queued',
            },
        });
    }
    async markWritingAnswersGrading(answerIds) {
        await this.prisma.answer.updateMany({
            where: { id: { in: answerIds } },
            data: {
                aiScore: null,
                aiFeedback: 'AI 批改中，請稍後重新整理。',
                aiModel: 'ai_grading',
            },
        });
    }
    upsertWritingQueueJob(sessionId, answerIds, estimatedChars, attempts = 0) {
        const existing = this.writingJobsBySession.get(sessionId);
        if (existing) {
            existing.answerIds = Array.from(new Set([...existing.answerIds, ...answerIds]));
            existing.attempts = Math.max(existing.attempts, attempts);
            existing.estimatedChars = Math.max(existing.estimatedChars, estimatedChars);
            return;
        }
        if (this.writingJobsInFlight.has(sessionId)) {
            return;
        }
        const job = {
            sessionId,
            answerIds: Array.from(new Set(answerIds)),
            attempts,
            queuedAt: Date.now(),
            estimatedChars,
        };
        this.writingJobs.push(job);
        this.writingJobsBySession.set(sessionId, job);
    }
    getWritingQueueSessionState(sessionId) {
        this.resetWritingMinuteBucketIfNeeded();
        const inFlight = Array.from(this.writingJobsInFlight);
        const queued = this.writingJobs
            .map((job) => job.sessionId)
            .filter((id, index, arr) => arr.indexOf(id) === index && !this.writingJobsInFlight.has(id));
        const ordered = [...inFlight, ...queued.filter((id) => !inFlight.includes(id))];
        const position = ordered.findIndex((id) => id === sessionId);
        if (position >= 0) {
            const state = inFlight.includes(sessionId) ? 'grading' : 'queued';
            const positionOneBased = position + 1;
            const requestsNeeded = Math.max(1, Math.ceil(positionOneBased / MAX_WRITING_SESSIONS_PER_BATCH));
            const requestsRemainingThisMinute = Math.max(0, MAX_AI_REQUESTS_PER_MINUTE - this.writingRequestsStartedThisMinute);
            let estimatedWaitSeconds = 30;
            if (state === 'queued') {
                if (requestsNeeded <= requestsRemainingThisMinute) {
                    estimatedWaitSeconds = WRITING_BATCH_WAIT_MS / 1000;
                }
                else {
                    const overflowRequests = requestsNeeded - requestsRemainingThisMinute;
                    estimatedWaitSeconds =
                        Math.ceil(WRITING_BATCH_WAIT_MS / 1000) +
                            overflowRequests * Math.ceil(60 / MAX_AI_REQUESTS_PER_MINUTE);
                }
            }
            return {
                state,
                position: positionOneBased,
                total: ordered.length,
                estimatedWaitSeconds,
            };
        }
        return { state: 'idle', position: null, total: ordered.length, estimatedWaitSeconds: null };
    }
    async getWritingQueueOverview(actor) {
        if (String(actor.email || '').trim().toLowerCase() !== AI_QUEUE_VIEWER_EMAIL) {
            throw new common_1.BadRequestException('此帳號無權查看 AI 序列');
        }
        const rows = await this.prisma.examSession.findMany({
            where: {
                answers: {
                    some: {
                        aiModel: { in: ['ai_queued', 'ai_grading'] },
                    },
                },
            },
            orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
            include: {
                student: {
                    select: {
                        id: true,
                        studentId: true,
                        name: true,
                        schoolName: true,
                        classes: {
                            select: {
                                class: { select: { id: true, name: true } },
                            },
                            orderBy: { classId: 'asc' },
                        },
                    },
                },
                exam: { select: { id: true, title: true } },
                answers: {
                    where: { aiModel: { in: ['ai_queued', 'ai_grading'] } },
                    select: { id: true, aiModel: true, aiFeedback: true, question: { select: { id: true, orderNum: true, type: true } } },
                    orderBy: { question: { orderNum: 'asc' } },
                },
            },
        });
        return {
            total: rows.length,
            queued: rows.filter((row) => row.answers.some((answer) => answer.aiModel === 'ai_queued')).length,
            grading: rows.filter((row) => row.answers.some((answer) => answer.aiModel === 'ai_grading')).length,
            items: rows.map((row) => {
                const queueState = this.getWritingQueueSessionState(row.id);
                const dbState = row.answers.some((answer) => answer.aiModel === 'ai_grading') ? 'grading' : 'queued';
                return {
                    sessionId: row.id,
                    state: queueState.state !== 'idle' ? queueState.state : dbState,
                    position: queueState.position,
                    totalInMemoryQueue: queueState.total,
                    estimatedWaitSeconds: queueState.estimatedWaitSeconds,
                    submittedAt: row.submittedAt,
                    student: {
                        id: row.student.id,
                        studentId: row.student.studentId,
                        name: row.student.name,
                        schoolName: row.student.schoolName,
                    },
                    classes: row.student.classes.map((entry) => entry.class),
                    exam: row.exam,
                    answers: row.answers.map((answer) => ({
                        id: answer.id,
                        aiModel: answer.aiModel,
                        aiFeedback: answer.aiFeedback,
                        question: answer.question,
                    })),
                };
            }),
        };
    }
    async requeueWritingJob(job) {
        await this.markWritingAnswersQueued(job.answerIds, job.attempts);
        this.upsertWritingQueueJob(job.sessionId, job.answerIds, job.estimatedChars, job.attempts);
        this.scheduleWritingPump(this.msUntilNextMinute());
    }
    buildWritingBatchJobs() {
        if (this.writingJobs.length === 0) {
            return [];
        }
        const now = Date.now();
        const oldest = this.writingJobs[0];
        const waitedLongEnough = this.writingJobs.length >= MAX_WRITING_SESSIONS_PER_BATCH ||
            now - oldest.queuedAt >= WRITING_BATCH_WAIT_MS;
        if (!waitedLongEnough) {
            this.scheduleWritingPump(WRITING_BATCH_WAIT_MS - (now - oldest.queuedAt) + 50);
            return [];
        }
        const batch = [];
        let totalChars = 0;
        while (this.writingJobs.length > 0 && batch.length < MAX_WRITING_SESSIONS_PER_BATCH) {
            const next = this.writingJobs[0];
            const nextChars = totalChars + next.estimatedChars;
            if (batch.length > 0 && nextChars > MAX_WRITING_BATCH_ESTIMATED_CHARS) {
                break;
            }
            this.writingJobs.shift();
            const latest = this.writingJobsBySession.get(next.sessionId);
            if (latest !== next) {
                continue;
            }
            this.writingJobsBySession.delete(next.sessionId);
            totalChars = nextChars;
            batch.push(next);
        }
        return batch;
    }
    async runWritingQueueBatch(jobs) {
        try {
            await this.markWritingAnswersGrading(jobs.flatMap((job) => job.answerIds));
            await this.gradeWritingAnswersBatch(jobs);
        }
        catch (err) {
            const retryableJobs = jobs.filter((job) => job.attempts < MAX_WRITING_QUEUE_RETRIES);
            if (this.isRetryableAiError(err) && retryableJobs.length > 0) {
                this.logger.warn(`writing batch grading retry queued sessions=${jobs.map((job) => job.sessionId).join(',')} : ${this.stringifyAiErr(err).slice(0, 300)}`);
                for (const job of jobs) {
                    if (job.attempts < MAX_WRITING_QUEUE_RETRIES) {
                        await this.requeueWritingJob({
                            ...job,
                            attempts: job.attempts + 1,
                        });
                    }
                    else {
                        await this.handleWritingAiFailure(job.answerIds, err);
                    }
                }
                return;
            }
            for (const job of jobs) {
                await this.handleWritingAiFailure(job.answerIds, err);
            }
        }
        finally {
            for (const job of jobs) {
                this.writingJobsInFlight.delete(job.sessionId);
            }
            void this.pumpWritingQueue();
        }
    }
    async pumpWritingQueue() {
        if (this.writingPumpActive) {
            return;
        }
        this.writingPumpActive = true;
        try {
            this.resetWritingMinuteBucketIfNeeded();
            while (this.writingJobs.length > 0 &&
                this.writingRequestsStartedThisMinute < MAX_AI_REQUESTS_PER_MINUTE) {
                const jobs = this.buildWritingBatchJobs();
                if (jobs.length === 0) {
                    break;
                }
                for (const job of jobs) {
                    this.writingJobsInFlight.add(job.sessionId);
                }
                this.writingRequestsStartedThisMinute += 1;
                void this.runWritingQueueBatch(jobs);
            }
            if (this.writingJobs.length > 0) {
                const oldest = this.writingJobs[0];
                const waitForBatch = Math.max(0, WRITING_BATCH_WAIT_MS - (Date.now() - oldest.queuedAt) + 50);
                const waitForMinute = this.writingRequestsStartedThisMinute >= MAX_AI_REQUESTS_PER_MINUTE
                    ? this.msUntilNextMinute()
                    : waitForBatch;
                this.scheduleWritingPump(waitForMinute);
            }
        }
        finally {
            this.writingPumpActive = false;
        }
    }
    buildWritingBatchPrompt(sessions) {
        const inputPayload = {
            sessions: sessions.map((session) => ({
                sessionId: session.sessionId,
                items: session.items.map((item) => ({
                    answerId: item.answerId,
                    questionId: item.questionId,
                    orderNum: item.orderNum,
                    questionType: item.type,
                    maxPoints: item.maxPoints,
                    targetWords: item.type === 'essay'
                        ? [item.word1, item.word2].filter(Boolean)
                        : [],
                    writingDurationSeconds: item.writingDurationSeconds ?? 0,
                    wordCount: item.wordCount ?? 0,
                    prompt: String(item.promptText ?? '').trim(),
                    studentAnswer: String(item.studentAnswer ?? '').trim(),
                })),
            })),
        };
        return `You are an English writing evaluator. Grade all submitted writing items for MULTIPLE students in ONE response.

General rules:
- Return valid JSON only. Do not use markdown.
- Evaluate each student independently. Never compare one student with another.
- Within each student, evaluate each item independently.
- The response must contain exactly the submitted sessionId values and exactly the submitted answerId and questionId pairs.
- Never merge, rename, reuse, or infer another student's answer. Each item must stay under its original sessionId.
- Do not include analysis, revision samples, headings, or extra explanation.
- For type "essay", use this exact grading policy for a "Two-Word Sentence Writing" quiz item:
  - Role: Professional English Teacher grading a "Two-Word Sentence Writing" quiz.
  - Objective: the student must use the target words to write exactly one coherent sentence.
  - Flexibility: target words may change form and may appear in any order.
  - Zero Marks (0/20): nonsensical, missing target words, or more than one sentence.
  - Scoring Logic: base 20 points per question.
  - Deductions: deduct 5 marks per unique error category only once each: Grammar, Spelling, Punctuation, Capitalization.
  - Rule of One: multiple errors in the same category only cause one -5 deduction.
  - Minimum raw score is 0.
  - Convert the final raw score to aiScore on a 0-100 scale.
  - For essay items, aiFeedback must be bilingual and use this exact plain-text template:
    Q[<orderNum>]: [Target Words]
    Original: [Student's Sentence]
    Error Analysis: [Category] - [Specific Detail]
    Score: [rawScore]/20
    Feedback:
    Correction: [Fixed sentence]
    Explanation: [Brief EN/ZH explanation]
    Example: [One model sentence]
  - If the sentence is correct, use "Error Analysis: None - Sentence is correct."
  - The Feedback section must include a correction, a brief explanation, and one model sentence.
  - Keep the Feedback section concise at about 30-50 words total in combined EN/ZH.
  - Do not omit any template line.
- For type "paragraph_writing", use the Academic Writing Specialist rubric below.
- For type "paragraph_writing", return writingScore on a 0-5 scale, CEFR level, and aiScore converted to percentage by writingScore / 5 * 100.
- For type "paragraph_writing", aiFeedback must be bilingual in this exact inline format:
  EN: <one concise English sentence>
  ZH: <one concise Traditional Chinese sentence>
- In both languages, mention strengths first, then weakness or actionable advice.
- Blank answers receive 0.

Academic Writing Specialist Evaluator
Role: You are a professional Academic Writing Specialist and ESL Educator. Your goal is to provide a rigorous, diagnostic evaluation of a student's paragraph, focusing on linguistic precision and structural development.
Instructions:
Strict Assessment: Evaluate the response on the 0-5 scale. Maintain high academic standards and do not be overly lenient.
CEFR Mapping: Assign a CEFR level (A1-C2) based on linguistic facility, complexity, and accuracy.
Balanced Feedback Loop: Always mention strengths first, then weaknesses and specific advice.
Scoring & CEFR Reference:
5 (C1/C2): Fully successful; consistent facility, precise vocabulary, well-elaborated ideas.
4 (B2): Generally successful; clear progression, varied sentence structure, minimal errors.
3 (B1/B2): Partially successful; noticeable grammar or usage errors, or limited development of ideas.
2 (A2/B1): Mostly unsuccessful; limited range of expression, frequent errors that obscure meaning.
1 (A1/A2): Unsuccessful; incoherent or extremely limited in scope.
- For paragraph_writing output, keep the response compact:
  - aiFeedback:
    - exactly one short English sentence and one short Traditional Chinese sentence
    - use the exact format "EN: ... ZH: ..."
    - strengths first, then weakness or actionable suggestion
  - overallFeedbackEn: 1-2 concise English sentences
  - overallFeedbackZh: 1-2 concise Traditional Chinese sentences
- Do not include markdown headings, diagnostic sections, or exemplary revision text in the JSON values.

Output JSON shape:
{
  "sessions": [
    {
      "sessionId": <number>,
      "items": [
        {
          "answerId": <number>,
          "questionId": <number>,
          "aiScore": <number 0..100>,
          "aiFeedback": "<concise feedback based on type rules above>",
          "writingScore": <number 0..5 or null>,
          "cefrLevel": "<string or null>"
        }
      ]
    }
  ]
}

Examples of valid aiFeedback:
- "EN: She runs daily. ZH: 句子正確通順。"
- "EN: Use \"He runs fast.\" ZH: 缺少目標字。"
- "EN: Clear main idea; add more support. ZH: 主旨清楚，建議補強論述。"

Submitted writing sessions:

${JSON.stringify(inputPayload, null, 2)}`;
    }
    extractJsonObject(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) {
            throw new Error('Empty AI response');
        }
        try {
            return JSON.parse(trimmed);
        }
        catch {
            const start = trimmed.indexOf('{');
            const end = trimmed.lastIndexOf('}');
            if (start < 0 || end <= start) {
                throw new Error(`No JSON object in AI response: ${trimmed.slice(0, 200)}`);
            }
            return JSON.parse(trimmed.slice(start, end + 1));
        }
    }
    normalizeScoreResult(parsed, model) {
        let score = Number(parsed.score);
        if (!Number.isFinite(score))
            score = 0;
        const feedback = String(parsed.feedback ?? '').trim();
        return {
            score: Math.min(100, Math.max(0, Math.round(score * 100) / 100)),
            feedback: feedback || 'AI 已完成評分。',
            model,
        };
    }
    async scoreWithOpenAI(prompt) {
        if (!this.openai)
            throw new Error('OpenAI API key not configured');
        const model = this.resolveOpenAiModel();
        const response = await this.openai.chat.completions.create({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.3,
            max_tokens: 600,
            response_format: { type: 'json_object' },
        });
        const content = response.choices[0]?.message?.content || '';
        return this.normalizeScoreResult(this.extractJsonObject(content), model);
    }
    async scoreWithGemini(prompt) {
        if (!this.gemini)
            throw new Error('Gemini API key not configured');
        const model = this.resolveGeminiModel();
        const response = await this.gemini.models.generateContent({
            model,
            contents: `${prompt}\n\nReturn valid JSON only. No markdown fences, no explanation outside JSON.`,
        });
        const content = response.text || '';
        return this.normalizeScoreResult(this.extractJsonObject(content), model);
    }
    stringifyAiErr(err) {
        if (err instanceof Error)
            return err.message;
        try {
            return JSON.stringify(err);
        }
        catch {
            return String(err);
        }
    }
    parseWritingBatchResponse(raw, expected) {
        const parsed = this.extractJsonObject(raw);
        const sessionRows = parsed.sessions;
        if (!Array.isArray(sessionRows)) {
            throw new Error('AI writing response missing sessions array');
        }
        const expectedBySessionId = new Map(expected.map((session) => [session.sessionId, session]));
        const sessions = [];
        const seenSessionIds = new Set();
        for (const sessionRow of sessionRows) {
            const sessionId = Number(sessionRow.sessionId);
            if (seenSessionIds.has(sessionId)) {
                throw new Error(`AI writing response duplicated sessionId=${sessionId}`);
            }
            seenSessionIds.add(sessionId);
            const expectedSession = expectedBySessionId.get(sessionId);
            if (!expectedSession) {
                throw new Error(`AI writing response session mismatch sessionId=${sessionId}`);
            }
            const rows = sessionRow.items;
            if (!Array.isArray(rows)) {
                throw new Error(`AI writing response missing items array for sessionId=${sessionId}`);
            }
            const expectedByAnswerId = new Map(expectedSession.items.map((item) => [item.answerId, item]));
            const items = [];
            const seenAnswerIds = new Set();
            for (const row of rows) {
                const answerId = Number(row.answerId);
                const questionId = Number(row.questionId);
                if (seenAnswerIds.has(answerId)) {
                    throw new Error(`AI writing response duplicated answerId=${answerId} in sessionId=${sessionId}`);
                }
                seenAnswerIds.add(answerId);
                const expectedItem = expectedByAnswerId.get(answerId);
                if (!expectedItem || expectedItem.questionId !== questionId) {
                    throw new Error(`AI writing response item mismatch sessionId=${sessionId} answerId=${answerId} questionId=${questionId}`);
                }
                let aiScore = Number(row.aiScore);
                if (!Number.isFinite(aiScore))
                    aiScore = 0;
                aiScore = Math.min(100, Math.max(0, Math.round(aiScore * 100) / 100));
                const rawFeedback = String(row.aiFeedback ?? '').trim() || 'AI 已完成批改。';
                const aiFeedback = expectedItem.type === 'essay'
                    ? rawFeedback.slice(0, 900)
                    : rawFeedback.slice(0, 360);
                let writingScore = null;
                if (row.writingScore !== null && row.writingScore !== undefined && row.writingScore !== '') {
                    const rawScore = Number(row.writingScore);
                    writingScore = Number.isFinite(rawScore)
                        ? Math.min(5, Math.max(0, Math.round(rawScore * 100) / 100))
                        : null;
                }
                const cefrLevel = row.cefrLevel !== null && row.cefrLevel !== undefined
                    ? String(row.cefrLevel).trim() || null
                    : null;
                items.push({ answerId, questionId, aiScore, aiFeedback, writingScore, cefrLevel });
            }
            if (items.length !== expectedSession.items.length) {
                throw new Error(`AI writing response returned ${items.length} items, expected ${expectedSession.items.length} for sessionId=${sessionId}`);
            }
            sessions.push({
                sessionId,
                items,
                overallFeedbackEn: '',
                overallFeedbackZh: '',
            });
        }
        if (sessions.length !== expected.length) {
            throw new Error(`AI writing response returned ${sessions.length} sessions, expected ${expected.length}`);
        }
        return sessions;
    }
    isBatchRetryableQuotaError(err) {
        const msg = this.stringifyAiErr(err);
        return /429|RESOURCE_EXHAUSTED|quota|rate.?limit|exceeded your current quota|RetryInfo|too many requests/i.test(msg);
    }
    isHardGeminiQuotaExhausted(err) {
        const msg = this.stringifyAiErr(err);
        return /limit:\s*0,\s*model:\s*gemini|GenerateRequestsPerDayPerProjectPerModel-FreeTier|free_tier_requests.*limit:\s*0/i.test(msg);
    }
    parseRetryAfterMsFromError(err) {
        const msg = this.stringifyAiErr(err);
        const m = msg.match(/retry in ([\d.]+)\s*s/i);
        if (!m)
            return null;
        const sec = parseFloat(m[1]);
        if (!Number.isFinite(sec))
            return null;
        return Math.min(120_000, Math.ceil(sec * 1000) + 1000);
    }
    delay(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
    isRetryableAiError(err) {
        const kind = classifyAiScoringError(err);
        return kind === 'rate_limit' || kind === 'provider';
    }
    async retryTransientAi(label, fn, maxAttempts = 4) {
        let last;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            try {
                return await fn();
            }
            catch (err) {
                last = err;
                if (!this.isRetryableAiError(err) || attempt >= maxAttempts - 1) {
                    throw err;
                }
                const wait = this.parseRetryAfterMsFromError(err) ??
                    Math.min(120_000, 8_000 * Math.pow(2, attempt) + Math.floor(Math.random() * 2000));
                this.logger.warn(`${label} temporary failure, waiting ${wait}ms (attempt ${attempt + 1}/${maxAttempts}): ${this.stringifyAiErr(err).slice(0, 300)}`);
                await this.delay(wait);
            }
        }
        throw last;
    }
    async callBatchGradingOpenAI(model, prompt) {
        if (!this.openai) {
            throw new common_1.BadRequestException('OpenAI API key not configured');
        }
        const maxAttempts = 3;
        let last;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            try {
                const response = await this.openai.chat.completions.create({
                    model,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: 0.2,
                    max_tokens: 8192,
                    response_format: {
                        type: 'json_schema',
                        json_schema: {
                            name: 'writing_batch_grading',
                            strict: true,
                            schema: {
                                type: 'object',
                                additionalProperties: false,
                                required: ['sessions'],
                                properties: {
                                    sessions: {
                                        type: 'array',
                                        items: {
                                            type: 'object',
                                            additionalProperties: false,
                                            required: ['sessionId', 'items'],
                                            properties: {
                                                sessionId: { type: 'number' },
                                                items: {
                                                    type: 'array',
                                                    items: {
                                                        type: 'object',
                                                        additionalProperties: false,
                                                        required: ['answerId', 'questionId', 'aiScore', 'aiFeedback', 'writingScore', 'cefrLevel'],
                                                        properties: {
                                                            answerId: { type: 'number' },
                                                            questionId: { type: 'number' },
                                                            aiScore: { type: 'number' },
                                                            aiFeedback: { type: 'string' },
                                                            writingScore: { type: ['number', 'null'] },
                                                            cefrLevel: { type: ['string', 'null'] },
                                                        },
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                });
                return response.choices[0]?.message?.content || '';
            }
            catch (err) {
                last = err;
                const retryable = this.isRetryableAiError(err);
                if (attempt < maxAttempts - 1 && retryable) {
                    const wait = this.parseRetryAfterMsFromError(err) ?? 4000 * (attempt + 1);
                    this.logger.warn(`OpenAI batch grading rate limited, waiting ${wait}ms (attempt ${attempt + 1}/${maxAttempts})`);
                    await this.delay(wait);
                    continue;
                }
                throw err;
            }
        }
        throw last;
    }
    async callBatchGradingGemini(prompt) {
        if (!this.gemini) {
            throw new common_1.BadRequestException('Gemini API key not configured (batch grading uses OpenAI when AI_MODEL is gpt*)');
        }
        const geminiModel = this.resolveGeminiModel();
        const augmented = `${prompt}\n\nOutput: valid JSON only, same keys as specified. No markdown.`;
        const maxSoftRetries = 2;
        let last;
        for (let attempt = 0; attempt <= maxSoftRetries; attempt++) {
            try {
                const response = await this.gemini.models.generateContent({
                    model: geminiModel,
                    contents: augmented,
                });
                return response.text || '';
            }
            catch (err) {
                last = err;
                if (this.isHardGeminiQuotaExhausted(err)) {
                    throw err;
                }
                if (!this.isBatchRetryableQuotaError(err) && !this.isRetryableAiError(err)) {
                    throw err;
                }
                if (attempt >= maxSoftRetries) {
                    throw err;
                }
                const wait = this.parseRetryAfterMsFromError(err) ??
                    Math.min(120_000, 12_000 * Math.pow(2, attempt) + Math.floor(Math.random() * 2000));
                this.logger.warn(`Gemini batch grading rate limited, waiting ${wait}ms (calls used so far: ${attempt + 1}/${maxSoftRetries + 1})`);
                await this.delay(wait);
            }
        }
        throw last;
    }
    async callBatchGradingModel(prompt) {
        if (this.resolvePrimaryAiProvider() === 'openai') {
            const model = this.resolveOpenAiModel();
            const raw = await this.callBatchGradingOpenAI(model, prompt);
            return { raw, modelUsed: model };
        }
        try {
            const raw = await this.callBatchGradingGemini(prompt);
            return { raw, modelUsed: this.resolveGeminiModel() };
        }
        catch (err) {
            if (this.openai) {
                this.logger.warn(`Gemini batch grading failed, using OpenAI fallback (${DEFAULT_OPENAI_MODEL}): ${this.stringifyAiErr(err).slice(0, 500)}`);
                const raw = await this.callBatchGradingOpenAI(DEFAULT_OPENAI_MODEL, prompt);
                return { raw, modelUsed: DEFAULT_OPENAI_MODEL };
            }
            throw err;
        }
    }
    async scoreAI(prompt) {
        const provider = this.resolvePrimaryAiProvider();
        try {
            if (provider === 'openai') {
                return await this.retryTransientAi('OpenAI scoring', () => this.scoreWithOpenAI(prompt));
            }
            return await this.retryTransientAi('Gemini scoring', () => this.scoreWithGemini(prompt));
        }
        catch (error) {
            this.logger.warn(`Primary AI scoring failed, trying fallback: ${error}`);
            try {
                if (provider === 'openai' && this.gemini) {
                    return await this.retryTransientAi('Gemini fallback scoring', () => this.scoreWithGemini(prompt), 3);
                }
                else if (provider === 'gemini' && this.openai) {
                    return await this.retryTransientAi('OpenAI fallback scoring', () => this.scoreWithOpenAI(prompt), 3);
                }
            }
            catch (fallbackError) {
                this.logger.warn(`Fallback scoring also failed: ${fallbackError}`);
            }
            throw error;
        }
    }
    async markEssayPendingReview(answerId, err) {
        const kind = classifyAiScoringError(err);
        const detail = err instanceof Error ? err.message : String(err);
        const logPayload = {
            answerId,
            kind,
            detailPreview: detail.slice(0, 500),
        };
        if (kind === 'rate_limit') {
            this.logger.warn(`AI scoring rate-limited / quota; marking pending_review ${JSON.stringify(logPayload)}`);
        }
        else {
            this.logger.warn(`AI scoring failed; marking pending_review ${JSON.stringify(logPayload)}`);
        }
        await this.prisma.answer.update({
            where: { id: answerId },
            data: {
                aiScore: 0,
                aiFeedback: kind === 'rate_limit'
                    ? 'AI 評分服務目前配額不足，已暫以 0 分記錄並標記為待人工複閱。'
                    : `AI 評分暫時無法完成，已暫以 0 分記錄並標記為待人工複閱。原因：${detail.slice(0, 160)}`,
                aiModel: 'pending_review',
            },
        });
    }
    async scoreObjectiveOnly(sessionId) {
        const answers = await this.prisma.answer.findMany({
            where: { sessionId, aiScore: null },
            include: { question: true },
        });
        const results = [];
        for (const answer of answers) {
            const q = answer.question;
            if (WRITING_QUESTION_TYPES.includes(q.type)) {
                continue;
            }
            const content = answer.content?.trim();
            if (!content) {
                await this.prisma.answer.update({
                    where: { id: answer.id },
                    data: {
                        aiScore: 0,
                        aiFeedback: '未作答',
                        aiModel: 'system',
                    },
                });
                results.push({ answerId: answer.id, skipped: true });
                continue;
            }
            if (q.type === 'multiple_choice') {
                const score = content === q.answer ? 100 : 0;
                const feedback = score === 100 ? '正確' : `錯誤 (正確答案: ${q.answer})`;
                await this.prisma.answer.update({
                    where: { id: answer.id },
                    data: { aiScore: score, aiFeedback: feedback, aiModel: 'system' },
                });
                results.push({ answerId: answer.id, score, feedback });
                continue;
            }
            if (q.type === 'multiple_selection') {
                const studentAns = content.split(',').sort().join(',');
                const correctAns = q.answer?.split(',').sort().join(',');
                const score = studentAns === correctAns ? 100 : 0;
                const feedback = score === 100 ? '正確' : `錯誤 (正確答案: ${q.answer})`;
                await this.prisma.answer.update({
                    where: { id: answer.id },
                    data: { aiScore: score, aiFeedback: feedback, aiModel: 'system' },
                });
                results.push({ answerId: answer.id, score, feedback });
                continue;
            }
            await this.prisma.answer.update({
                where: { id: answer.id },
                data: {
                    aiScore: 0,
                    aiFeedback: `未知題型 (${q.type})，請人工複閱`,
                    aiModel: 'pending_review',
                },
            });
            results.push({ answerId: answer.id, pendingReview: true, kind: 'unknown_type' });
        }
        await this.finalizeSessionStatusAfterScoring(sessionId);
        return results;
    }
    static essayAnswerNeedsAiGrading(answer) {
        if (!answer)
            return true;
        if (answer.aiModel === 'ai_queued')
            return true;
        if (answer.aiModel === 'ai_grading')
            return true;
        if (answer.aiModel === 'pending_review')
            return true;
        if (answer.aiScore === null || answer.aiScore === undefined)
            return true;
        return false;
    }
    async finalizeSessionStatusAfterScoring(sessionId) {
        const session = await this.prisma.examSession.findUnique({
            where: { id: sessionId },
            include: {
                exam: {
                    include: {
                        questions: { select: { id: true, type: true } },
                    },
                },
            },
        });
        if (!session)
            return;
        const essayQuestionIds = session.exam.questions
            .filter((q) => WRITING_QUESTION_TYPES.includes(q.type))
            .map((q) => q.id);
        if (essayQuestionIds.length === 0) {
            await this.prisma.examSession.update({
                where: { id: sessionId },
                data: { status: 'graded' },
            });
            return;
        }
        const rows = await this.prisma.answer.findMany({
            where: { sessionId, questionId: { in: essayQuestionIds } },
            select: { questionId: true, aiScore: true, aiModel: true },
        });
        let pending = 0;
        for (const qid of essayQuestionIds) {
            const row = rows.find((r) => r.questionId === qid);
            if (ScoringService_1.essayAnswerNeedsAiGrading(row))
                pending++;
        }
        if (pending === 0) {
            await this.prisma.examSession.update({
                where: { id: sessionId },
                data: { status: 'graded' },
            });
        }
    }
    async scoreSession(sessionId, actor) {
        const session = await this.prisma.examSession.findUnique({
            where: { id: sessionId },
            select: { id: true, examId: true, student: { select: { id: true } } },
        });
        if (!session) {
            throw new common_1.NotFoundException('考試工作階段不存在');
        }
        await (0, access_1.ensureExamAccess)(this.prisma, actor, session.examId);
        await (0, access_1.ensureStudentAccess)(this.prisma, actor, session.student.id);
        return this.scoreSubmittedSession(sessionId, true);
    }
    async scoreSubmittedSession(sessionId, forceWritingRegrade = false) {
        const objective = await this.scoreObjectiveOnly(sessionId);
        const writing = await this.queueWritingAiGradingForSession(sessionId, forceWritingRegrade);
        return { objective, writing };
    }
    async queueWritingAiGradingForSession(sessionId, force = false) {
        const prep = await this.prepareWritingAnswersForAiGrading(sessionId, force);
        if (prep.answerIds.length === 0) {
            await this.finalizeSessionStatusAfterScoring(sessionId);
            return { queued: 0 };
        }
        this.upsertWritingQueueJob(sessionId, prep.answerIds, prep.estimatedChars);
        void this.pumpWritingQueue();
        return { queued: prep.answerIds.length };
    }
    async prepareWritingAnswersForAiGrading(sessionId, force) {
        const session = await this.prisma.examSession.findUnique({
            where: { id: sessionId },
            include: {
                exam: {
                    include: {
                        questions: {
                            where: { type: { in: WRITING_QUESTION_TYPES } },
                            orderBy: { orderNum: 'asc' },
                        },
                    },
                },
                answers: true,
            },
        });
        if (!session)
            return { answerIds: [], estimatedChars: 0 };
        const pendingAnswerIds = [];
        const estimateInputs = [];
        const inFlight = this.writingJobsInFlight.has(sessionId);
        const queuedFeedback = `已進入 AI 批改佇列，系統會依每分鐘 ${MAX_AI_REQUESTS_PER_MINUTE} 筆上限分批送出。`;
        const targetAiModel = inFlight ? 'ai_grading' : 'ai_queued';
        const targetFeedback = inFlight ? 'AI 批改中，請稍後重新整理。' : queuedFeedback;
        for (const question of session.exam.questions) {
            const existing = session.answers.find((a) => a.questionId === question.id);
            const needs = force || ScoringService_1.essayAnswerNeedsAiGrading(existing);
            if (!needs)
                continue;
            const existingContent = String(existing?.content ?? '').trim();
            if (!existingContent) {
                await this.prisma.answer.upsert({
                    where: { sessionId_questionId: { sessionId, questionId: question.id } },
                    update: {
                        aiScore: 0,
                        aiFeedback: '未作答',
                        aiModel: 'system',
                        writingScore: question.type === 'paragraph_writing' ? 0 : null,
                        cefrLevel: null,
                    },
                    create: {
                        sessionId,
                        questionId: question.id,
                        content: '',
                        aiScore: 0,
                        aiFeedback: '未作答',
                        aiModel: 'system',
                        writingDurationSeconds: 0,
                        wordCount: 0,
                        writingScore: question.type === 'paragraph_writing' ? 0 : null,
                        cefrLevel: null,
                    },
                });
                continue;
            }
            const row = await this.prisma.answer.upsert({
                where: { sessionId_questionId: { sessionId, questionId: question.id } },
                update: {
                    aiScore: null,
                    aiFeedback: targetFeedback,
                    aiModel: targetAiModel,
                    writingScore: null,
                    cefrLevel: null,
                },
                create: {
                    sessionId,
                    questionId: question.id,
                    content: '',
                    aiScore: null,
                    aiFeedback: targetFeedback,
                    aiModel: targetAiModel,
                    writingDurationSeconds: 0,
                    wordCount: 0,
                },
            });
            pendingAnswerIds.push(row.id);
            estimateInputs.push({
                promptText: question.content,
                content: existingContent || row.content,
            });
        }
        return {
            answerIds: pendingAnswerIds,
            estimatedChars: this.estimateWritingJobChars(estimateInputs),
        };
    }
    async loadWritingSessionBatchPayload(sessionId, answerIds) {
        const answers = await this.prisma.answer.findMany({
            where: { id: { in: answerIds } },
            include: { question: true },
            orderBy: { question: { orderNum: 'asc' } },
        });
        const writingItems = [];
        for (const answer of answers) {
            const type = answer.question.type;
            if (!WRITING_QUESTION_TYPES.includes(type))
                continue;
            const content = String(answer.content ?? '').trim();
            if (!content) {
                await this.prisma.answer.update({
                    where: { id: answer.id },
                    data: {
                        aiScore: 0,
                        aiFeedback: '未作答',
                        aiModel: 'system',
                        writingScore: type === 'paragraph_writing' ? 0 : null,
                        cefrLevel: null,
                    },
                });
                continue;
            }
            writingItems.push({
                answerId: answer.id,
                questionId: answer.questionId,
                orderNum: answer.question.orderNum,
                type,
                maxPoints: Math.max(1, answer.question.maxPoints),
                promptText: answer.question.content,
                word1: answer.question.word1 ?? null,
                word2: answer.question.word2 ?? null,
                studentAnswer: answer.content,
                writingDurationSeconds: answer.writingDurationSeconds,
                wordCount: answer.wordCount,
            });
        }
        if (writingItems.length === 0) {
            await this.finalizeSessionStatusAfterScoring(sessionId);
            return null;
        }
        return { sessionId, items: writingItems };
    }
    async gradeWritingAnswersBatch(jobs) {
        const sessions = (await Promise.all(jobs.map((job) => this.loadWritingSessionBatchPayload(job.sessionId, job.answerIds)))).filter((session) => Boolean(session));
        if (sessions.length === 0) {
            return;
        }
        const prompt = this.buildWritingBatchPrompt(sessions);
        const { raw, modelUsed } = await this.callBatchGradingModel(prompt);
        const parsed = this.parseWritingBatchResponse(raw, sessions);
        await this.prisma.$transaction(async (tx) => {
            for (const session of parsed) {
                for (const item of session.items) {
                    await tx.answer.update({
                        where: { id: item.answerId },
                        data: {
                            aiScore: item.aiScore,
                            aiFeedback: item.aiFeedback,
                            aiModel: modelUsed,
                            writingScore: item.writingScore ?? null,
                            cefrLevel: item.cefrLevel ?? null,
                        },
                    });
                }
                await tx.examSession.update({
                    where: { id: session.sessionId },
                    data: {
                        overallFeedbackEn: session.overallFeedbackEn || null,
                        overallFeedbackZh: session.overallFeedbackZh || null,
                    },
                });
            }
        });
        for (const session of sessions) {
            await this.finalizeSessionStatusAfterScoring(session.sessionId);
        }
    }
    async handleWritingAiFailure(answerIds, err) {
        for (const answerId of answerIds) {
            await this.markEssayPendingReview(answerId, err);
        }
    }
    async batchGradeEssaysForExamAndClass(examId, classId, actor) {
        await (0, access_1.ensureExamAccess)(this.prisma, actor, examId);
        await (0, access_1.ensureClassAccess)(this.prisma, actor, classId);
        const link = await this.prisma.examClass.findUnique({
            where: { examId_classId: { examId, classId } },
        });
        if (!link) {
            throw new common_1.BadRequestException('此考卷與該班級無關聯');
        }
        const exam = await this.prisma.exam.findFirst({
            where: { id: examId, deletedAt: null },
            include: {
                questions: { orderBy: { orderNum: 'asc' } },
            },
        });
        if (!exam) {
            throw new common_1.NotFoundException('考卷不存在');
        }
        const writingQuestions = exam.questions.filter((q) => WRITING_QUESTION_TYPES.includes(q.type));
        const summary = {
            examId,
            classId,
            processed: 0,
            skipped: 0,
            failed: [],
        };
        if (writingQuestions.length === 0) {
            return { ...summary, message: '此考卷無非選擇題，無需 AI 批改' };
        }
        const writingIds = writingQuestions.map((q) => q.id);
        const sessions = await this.prisma.examSession.findMany({
            where: {
                examId,
                student: { classes: { some: { classId } } },
                OR: [
                    { status: 'submitted' },
                    {
                        status: 'graded',
                        answers: {
                            some: {
                                questionId: { in: writingIds },
                                OR: [{ aiScore: null }, { aiModel: { in: ['ai_queued', 'ai_grading', 'pending_review'] } }],
                            },
                        },
                    },
                ],
            },
            include: {
                answers: true,
            },
        });
        for (const session of sessions) {
            const needs = writingQuestions.some((q) => {
                const a = session.answers.find((x) => x.questionId === q.id);
                return ScoringService_1.essayAnswerNeedsAiGrading(a);
            });
            if (!needs) {
                summary.skipped++;
                continue;
            }
            try {
                await this.scoreSubmittedSession(session.id, true);
                summary.processed++;
            }
            catch (err) {
                const reason = err instanceof Error ? err.message : String(err);
                this.logger.warn(`queue writing grading failed session=${session.id} ${reason}`);
                summary.failed.push({ sessionId: session.id, reason });
            }
        }
        return {
            ...summary,
            message: '已將非選擇題送入 AI 批改佇列，請稍後重新整理查看結果。',
        };
    }
    async markSessionEssaysBatchParseFailed(sessionId, essayQuestionIds, detail) {
        for (const questionId of essayQuestionIds) {
            const existing = await this.prisma.answer.findUnique({
                where: { sessionId_questionId: { sessionId, questionId } },
            });
            if (existing?.aiScore !== null && existing?.aiScore !== undefined) {
                continue;
            }
            await this.prisma.answer.upsert({
                where: { sessionId_questionId: { sessionId, questionId } },
                update: {
                    aiScore: 0,
                    aiFeedback: `集體批閱解析失敗，請人工複閱。${detail.slice(0, 400)}`,
                    aiModel: 'pending_review',
                },
                create: {
                    sessionId,
                    questionId,
                    content: '',
                    aiScore: 0,
                    aiFeedback: `集體批閱解析失敗，請人工複閱。${detail.slice(0, 400)}`,
                    aiModel: 'pending_review',
                },
            });
        }
    }
    async manualGradeAnswer(answerId, aiScore, aiFeedback, actor) {
        const raw = Number(aiScore);
        if (!Number.isFinite(raw)) {
            throw new common_1.BadRequestException('aiScore 需為 0–100 之數字');
        }
        const score = Math.min(100, Math.max(0, Math.round(raw * 100) / 100));
        const existing = await this.prisma.answer.findUnique({
            where: { id: answerId },
            select: {
                id: true,
                session: {
                    select: {
                        examId: true,
                        student: { select: { id: true } },
                    },
                },
            },
        });
        if (!existing) {
            throw new common_1.NotFoundException('找不到答案');
        }
        await (0, access_1.ensureExamAccess)(this.prisma, actor, existing.session.examId);
        await (0, access_1.ensureStudentAccess)(this.prisma, actor, existing.session.student.id);
        const data = {
            aiScore: score,
            aiModel: 'teacher_manual',
        };
        if (aiFeedback !== undefined) {
            const t = String(aiFeedback).trim();
            data.aiFeedback = t.length > 0 ? t : '教師人工評分';
        }
        return this.prisma.answer.update({
            where: { id: answerId },
            data,
            include: { question: true },
        });
    }
};
exports.ScoringService = ScoringService;
exports.ScoringService = ScoringService = ScoringService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService])
], ScoringService);
//# sourceMappingURL=scoring.service.js.map