/**
 * Repairs production exam data left by older flows:
 * - submitted/graded sessions with missing answer rows get blank 0-point answers.
 * - blank answers with missing score become 0-point system scores.
 * - objective answers with missing score are recalculated.
 * - non-empty writing answers with missing/queued/grading score are re-queued for AI.
 * - submittedAt sessions stuck in in_progress/paused are normalized.
 *
 * Usage from server/:
 *   npx ts-node scripts/repair-exam-integrity.ts --dry-run
 *   npx ts-node scripts/repair-exam-integrity.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as pg from 'pg';

const WRITING_TYPES = new Set([
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
]);
const SCORED_WRITING_TYPES = new Set([
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
]);
const OBJECTIVE_TYPES = new Set(['multiple_choice', 'multiple_selection']);
const DRY_RUN = process.argv.includes('--dry-run');

const pool = new pg.Pool({
  connectionString: process.env.DIRECT_URL || process.env.DB_URL || process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

type QuestionRow = {
  id: number;
  type: string;
  answer: string | null;
};

type AnswerRow = {
  id: number;
  questionId: number;
  content: string | null;
  aiScore: unknown;
  aiModel: string | null;
};

function isBlank(content: string | null | undefined): boolean {
  return String(content ?? '').trim().length === 0;
}

function normalizeMultiSelect(input: string | null | undefined): string {
  return String(input ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .sort()
    .join(',');
}

function objectiveScore(question: QuestionRow, answer: AnswerRow): { score: number; feedback: string } {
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

function writingNeedsQueue(answer: AnswerRow | undefined): boolean {
  if (!answer || isBlank(answer.content)) return false;
  if (answer.aiModel === 'ai_queued' || answer.aiModel === 'ai_grading') return true;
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
    const answerByQuestion = new Map<number, AnswerRow>(
      session.answers.map((answer) => [answer.questionId, answer]),
    );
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
              writingScore: SCORED_WRITING_TYPES.has(question.type) ? 0 : undefined,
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
              writingScore: SCORED_WRITING_TYPES.has(question.type) ? 0 : null,
              cefrLevel: null,
            },
          });
        }
        existing.aiScore = 0;
        existing.aiModel = 'system';
      }

      if (
        OBJECTIVE_TYPES.has(question.type) &&
        !isBlank(existing.content) &&
        (existing.aiScore === null || existing.aiModel === null)
      ) {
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
      if (!WRITING_TYPES.has(question.type)) return false;
      const answer = answerByQuestion.get(question.id);
      if (!answer || isBlank(answer.content)) return false;
      return (
        answer.aiScore === null ||
        answer.aiScore === undefined ||
        answer.aiModel === null ||
        answer.aiModel === 'ai_queued' ||
        answer.aiModel === 'ai_grading' ||
        answer.aiModel === 'pending_review'
      );
    });
    const targetStatus = hasPendingWriting ? 'submitted' : 'graded';
    if (session.status !== targetStatus) {
      if (targetStatus === 'graded') summary.sessionsMarkedGraded++;
      else summary.sessionsLeftSubmitted++;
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
      console.log(
        `[dry-run] session=${session.id} student=${session.studentId} exam=${session.examId} -> status=${targetStatus}, answered=${answeredCount}`,
      );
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
