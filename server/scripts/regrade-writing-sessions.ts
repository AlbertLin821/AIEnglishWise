import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ScoringService } from '../src/scoring/scoring.service';

const WRITING_TYPES = [
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'academic_discussion',
];
const DEFAULT_BATCH_SIZE = 5;
const DEFAULT_LOW_SCORE_THRESHOLD = 60;

type TargetSession = {
  sessionId: number;
  answerIds: number[];
  reason: string;
};

type AnswerSnapshot = {
  id: number;
  content: string | null;
};

type ScoringInternals = {
  gradeWritingAnswersBatch: (jobs: unknown[]) => Promise<void>;
  handleWritingAiFailure: (answerIds: number[], err: unknown) => Promise<void>;
};

function parseArgs() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const valueOf = (name: string, fallback: number) => {
    const prefix = `${name}=`;
    const raw = argv.find((arg) => arg.startsWith(prefix));
    if (!raw) return fallback;
    const value = Number(raw.slice(prefix.length));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
  };
  const stringOf = (name: string) => {
    const prefix = `${name}=`;
    const raw = argv.find((arg) => arg.startsWith(prefix));
    return raw ? raw.slice(prefix.length).trim() : undefined;
  };
  const dateOf = (name: string) => {
    const raw = stringOf(name);
    if (!raw) return undefined;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Invalid ${name}: ${raw}`);
    }
    return date;
  };

  return {
    all: args.has('--all'),
    dryRun: args.has('--dry-run'),
    examTitle: stringOf('--exam-title'),
    submittedAfter: dateOf('--submitted-after'),
    submittedBefore: dateOf('--submitted-before'),
    lowScoreThreshold: valueOf('--low-score-threshold', DEFAULT_LOW_SCORE_THRESHOLD),
    batchSize: valueOf('--batch-size', DEFAULT_BATCH_SIZE),
  };
}

function hasText(input: string | null | undefined): boolean {
  return String(input ?? '').trim().length > 0;
}

function scoreOf(answer: { aiScore: unknown; question?: { maxPoints?: unknown } | null }): number {
  const maxPoints = Math.max(1, Number(answer.question?.maxPoints) || 100);
  const raw = Number(answer.aiScore);
  const score = Number.isFinite(raw) ? raw : 0;
  return (score / 100) * maxPoints;
}

function sessionPercent(
  answers: Array<{ aiScore: unknown; question?: { maxPoints?: unknown } | null }>,
): number | null {
  if (answers.length === 0) return null;
  let earned = 0;
  let total = 0;
  for (const answer of answers) {
    const maxPoints = Math.max(1, Number(answer.question?.maxPoints) || 100);
    total += maxPoints;
    earned += scoreOf(answer);
  }
  return total > 0 ? Math.round((earned / total) * 100) : null;
}

async function main() {
  const options = parseArgs();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const prisma = app.get(PrismaService);
  const scoring = app.get(ScoringService) as unknown as ScoringInternals;

  try {
    const sessions = await prisma.examSession.findMany({
      where: {
        ...(options.examTitle ? { exam: { title: options.examTitle } } : {}),
        ...(options.submittedAfter || options.submittedBefore
          ? {
              submittedAt: {
                ...(options.submittedAfter ? { gte: options.submittedAfter } : {}),
                ...(options.submittedBefore ? { lt: options.submittedBefore } : {}),
              },
            }
          : {}),
        OR: [
          { status: { in: ['submitted', 'graded'] } },
          { submittedAt: { not: null } },
          { reviewStatus: { in: ['open', 'regrading'] } },
        ],
        answers: {
          some: {
            content: { not: '' },
            question: { type: { in: WRITING_TYPES } },
          },
        },
      },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      include: {
        exam: {
          select: { title: true },
        },
        answers: {
          include: {
            question: {
              select: { id: true, type: true, maxPoints: true },
            },
          },
        },
      },
    });

    const targets: TargetSession[] = [];
    for (const session of sessions) {
      const writingAnswers = session.answers.filter(
        (answer) => WRITING_TYPES.includes(answer.question?.type ?? '') && hasText(answer.content),
      );
      if (writingAnswers.length === 0) continue;

      const pct = sessionPercent(session.answers);
      const reasons = new Set<string>();
      if (options.all) reasons.add('all');
      if (session.reviewStatus === 'open' || session.reviewStatus === 'regrading') {
        reasons.add(`review:${session.reviewStatus}`);
      }
      if (pct !== null && pct < options.lowScoreThreshold) {
        reasons.add(`low_score:${pct}`);
      }
      if (session.answers.some((answer) => answer.aiModel === 'pending_review')) {
        reasons.add('pending_review');
      }
      if (session.answers.some((answer) => answer.aiScore === null || answer.aiScore === undefined)) {
        reasons.add('unscored');
      }

      if (reasons.size === 0) continue;
      targets.push({
        sessionId: session.id,
        answerIds: writingAnswers.map((answer) => answer.id),
        reason: Array.from(reasons).join(','),
      });
    }

    const answerIds = targets.flatMap((target) => target.answerIds);
    const snapshots = new Map<number, string | null>();
    if (answerIds.length > 0) {
      const rows: AnswerSnapshot[] = await prisma.answer.findMany({
        where: { id: { in: answerIds } },
        select: { id: true, content: true },
      });
      for (const row of rows) snapshots.set(row.id, row.content);
    }

    console.log(JSON.stringify({
      dryRun: options.dryRun,
      all: options.all,
      lowScoreThreshold: options.lowScoreThreshold,
      examTitle: options.examTitle ?? null,
      submittedAfter: options.submittedAfter?.toISOString() ?? null,
      submittedBefore: options.submittedBefore?.toISOString() ?? null,
      targetedSessions: targets.length,
      targetedAnswers: answerIds.length,
      sample: targets.slice(0, 10),
    }, null, 2));

    if (options.dryRun || targets.length === 0) return;

    for (let index = 0; index < targets.length; index += options.batchSize) {
      const chunk = targets.slice(index, index + options.batchSize);
      const chunkAnswerIds = chunk.flatMap((target) => target.answerIds);
      await prisma.answer.updateMany({
        where: { id: { in: chunkAnswerIds } },
        data: {
          aiScore: null,
          aiFeedback: '重新 AI 批改中，請稍後重新整理。',
          aiModel: 'ai_grading',
          writingScore: null,
          cefrLevel: null,
        },
      });
      try {
        await scoring.gradeWritingAnswersBatch(
          chunk.map((target) => ({
            sessionId: target.sessionId,
            answerIds: target.answerIds,
            attempts: 0,
            queuedAt: Date.now(),
            estimatedChars: 0,
          })),
        );
      } catch (err) {
        console.warn(
          `Batch failed for sessions ${chunk.map((target) => target.sessionId).join(',')}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        await scoring.handleWritingAiFailure(chunkAnswerIds, err);
      }

      const afterRows: AnswerSnapshot[] = await prisma.answer.findMany({
        where: { id: { in: chunkAnswerIds } },
        select: { id: true, content: true },
      });
      const changedContent = afterRows.filter((row) => snapshots.get(row.id) !== row.content);
      if (changedContent.length > 0) {
        throw new Error(
          `Safety check failed: answer.content changed for ids ${changedContent.map((row) => row.id).join(',')}`,
        );
      }
      console.log(`Regraded ${Math.min(index + options.batchSize, targets.length)} / ${targets.length} session(s)`);
    }

    console.log('Regrade complete. Verified answer.content unchanged for all targeted answers.');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exitCode = 1;
});
