"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const client_1 = require("@prisma/client");
const adapter_pg_1 = require("@prisma/adapter-pg");
const pg = __importStar(require("pg"));
const WRITING_TYPES = new Set(['essay', 'paragraph_writing']);
const OBJECTIVE_TYPES = new Set(['multiple_choice', 'multiple_selection']);
const DRY_RUN = process.argv.includes('--dry-run');
const pool = new pg.Pool({
    connectionString: process.env.DIRECT_URL || process.env.DB_URL || process.env.DATABASE_URL,
});
const adapter = new adapter_pg_1.PrismaPg(pool);
const prisma = new client_1.PrismaClient({ adapter });
function isBlank(content) {
    return String(content ?? '').trim().length === 0;
}
function normalizeMultiSelect(input) {
    return String(input ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .sort()
        .join(',');
}
function objectiveScore(question, answer) {
    const content = String(answer.content ?? '').trim();
    if (!content) {
        return { score: 0, feedback: '未作答' };
    }
    if (question.type === 'multiple_choice') {
        const correct = content === String(question.answer ?? '').trim();
        return {
            score: correct ? 100 : 0,
            feedback: correct ? '正確' : `錯誤 (正確答案: ${question.answer ?? ''})`,
        };
    }
    if (question.type === 'multiple_selection') {
        const correct = normalizeMultiSelect(content) === normalizeMultiSelect(question.answer);
        return {
            score: correct ? 100 : 0,
            feedback: correct ? '正確' : `錯誤 (正確答案: ${question.answer ?? ''})`,
        };
    }
    return { score: 0, feedback: `未知題型 (${question.type})，請人工複閱` };
}
function writingNeedsQueue(answer) {
    if (!answer || isBlank(answer.content))
        return false;
    if (answer.aiModel === 'ai_queued' || answer.aiModel === 'ai_grading')
        return true;
    return answer.aiScore === null || answer.aiScore === undefined || answer.aiModel === null;
}
async function main() {
    const summary = {
        dryRun: DRY_RUN,
        sessionsScanned: 0,
        sessionsStatusFixed: 0,
        sessionsMarkedGraded: 0,
        sessionsLeftSubmitted: 0,
        blankAnswersCreated: 0,
        blankAnswersZeroed: 0,
        objectiveAnswersScored: 0,
        writingAnswersQueued: 0,
        answeredCountsFixed: 0,
    };
    const sessions = await prisma.examSession.findMany({
        where: {
            OR: [
                { status: { in: ['submitted', 'graded'] } },
                { submittedAt: { not: null } },
            ],
        },
        include: {
            exam: {
                include: {
                    questions: { orderBy: { orderNum: 'asc' } },
                },
            },
            answers: true,
        },
        orderBy: { id: 'asc' },
    });
    summary.sessionsScanned = sessions.length;
    for (const session of sessions) {
        const answerByQuestion = new Map(session.answers.map((answer) => [answer.questionId, answer]));
        let changedThisSession = false;
        for (const question of session.exam.questions) {
            const existing = answerByQuestion.get(question.id);
            if (!existing) {
                summary.blankAnswersCreated++;
                changedThisSession = true;
                if (!DRY_RUN) {
                    const created = await prisma.answer.create({
                        data: {
                            sessionId: session.id,
                            questionId: question.id,
                            content: '',
                            aiScore: 0,
                            aiFeedback: '未作答',
                            aiModel: 'system',
                            writingDurationSeconds: WRITING_TYPES.has(question.type) ? 0 : undefined,
                            wordCount: WRITING_TYPES.has(question.type) ? 0 : undefined,
                            writingScore: question.type === 'paragraph_writing' ? 0 : undefined,
                            cefrLevel: null,
                        },
                    });
                    answerByQuestion.set(question.id, created);
                }
                continue;
            }
            if (isBlank(existing.content) && (existing.aiScore === null || existing.aiModel !== 'system')) {
                summary.blankAnswersZeroed++;
                changedThisSession = true;
                if (!DRY_RUN) {
                    await prisma.answer.update({
                        where: { id: existing.id },
                        data: {
                            aiScore: 0,
                            aiFeedback: '未作答',
                            aiModel: 'system',
                            writingScore: question.type === 'paragraph_writing' ? 0 : null,
                            cefrLevel: null,
                        },
                    });
                }
                existing.aiScore = 0;
                existing.aiModel = 'system';
            }
            if (OBJECTIVE_TYPES.has(question.type) &&
                !isBlank(existing.content) &&
                (existing.aiScore === null || existing.aiModel === null)) {
                const scored = objectiveScore(question, existing);
                summary.objectiveAnswersScored++;
                changedThisSession = true;
                if (!DRY_RUN) {
                    await prisma.answer.update({
                        where: { id: existing.id },
                        data: {
                            aiScore: scored.score,
                            aiFeedback: scored.feedback,
                            aiModel: 'system',
                        },
                    });
                }
                existing.aiScore = scored.score;
                existing.aiModel = 'system';
            }
            if (WRITING_TYPES.has(question.type) && writingNeedsQueue(existing)) {
                summary.writingAnswersQueued++;
                changedThisSession = true;
                if (!DRY_RUN) {
                    await prisma.answer.update({
                        where: { id: existing.id },
                        data: {
                            aiScore: null,
                            aiFeedback: '已進入 AI 批改佇列，系統會依每分鐘 15 筆上限分批送出。',
                            aiModel: 'ai_queued',
                            writingScore: null,
                            cefrLevel: null,
                        },
                    });
                }
                existing.aiScore = null;
                existing.aiModel = 'ai_queued';
            }
        }
        const answeredCount = Array.from(answerByQuestion.values()).filter((answer) => !isBlank(answer.content)).length;
        if (answeredCount !== session.answeredQuestionCount) {
            summary.answeredCountsFixed++;
            changedThisSession = true;
            if (!DRY_RUN) {
                await prisma.examSession.update({
                    where: { id: session.id },
                    data: { answeredQuestionCount: answeredCount },
                });
            }
        }
        const hasPendingWriting = session.exam.questions.some((question) => {
            if (!WRITING_TYPES.has(question.type))
                return false;
            const answer = answerByQuestion.get(question.id);
            if (!answer || isBlank(answer.content))
                return false;
            return (answer.aiScore === null ||
                answer.aiScore === undefined ||
                answer.aiModel === null ||
                answer.aiModel === 'ai_queued' ||
                answer.aiModel === 'ai_grading' ||
                answer.aiModel === 'pending_review');
        });
        const targetStatus = hasPendingWriting ? 'submitted' : 'graded';
        if (session.status !== targetStatus) {
            if (targetStatus === 'graded')
                summary.sessionsMarkedGraded++;
            else
                summary.sessionsLeftSubmitted++;
            if (session.status === 'in_progress' || session.status === 'paused') {
                summary.sessionsStatusFixed++;
            }
            changedThisSession = true;
            if (!DRY_RUN) {
                await prisma.examSession.update({
                    where: { id: session.id },
                    data: { status: targetStatus },
                });
            }
        }
        if (changedThisSession && DRY_RUN) {
            console.log(`[dry-run] session=${session.id} student=${session.studentId} exam=${session.examId} -> status=${targetStatus}, answered=${answeredCount}`);
        }
    }
    console.log(JSON.stringify(summary, null, 2));
}
main()
    .catch((e) => {
    console.error(e);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
});
//# sourceMappingURL=repair-exam-integrity.js.map