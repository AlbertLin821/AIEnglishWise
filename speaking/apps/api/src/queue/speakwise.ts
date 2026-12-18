import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { AiGateway } from '@speakingwise/ai';
import { speakWiseFromDetails, type SpeakWiseResult } from '@speakingwise/shared';
import {
  assessEfl,
  coachEfl,
  eflTaskKey,
  isScores,
  answerHash,
  type State,
  type Turn,
  type Generate,
} from '../toolkit.js';
import type { Preview } from '../exams/speaking-preview.js';
import { readTeachingAiSettings } from '../ai/teaching-settings.js';
import { matchWords } from './word-match.js';

type Store = Pick<Prisma.TransactionClient, 'attempt' | 'speakingBaseline' | 'speakingPreview'>;
type Attempt = {
  id: string;
  userId: string;
  taskId: string;
  mode: string;
  questionIndex: number;
  promptSnapshot: string | null;
  assessmentSnapshot: unknown;
  startedAt?: Date;
};
type Saved = {
  taskType: string;
  questionVersion?: string;
  content?: {
    text?: string;
    question?: string;
    imageAlt?: string;
    material?: unknown;
    card?: unknown;
    topic?: string;
    questions?: Array<{ text?: string | null }>;
    sentences?: Array<{ index: number; text?: string }>;
  };
  teacherReference?: unknown;
  aiSettings?: unknown;
};
type PrivateTurn = { state?: State; afterRetry?: Turn['after_retry']; key: string };
export type SpeakWiseScore = {
  model: string;
  provider: string;
  promptVersion: string;
  overall: number | null;
  dimensions: Record<string, number>;
  strengths: string[];
  improvements: string[];
  speakWise: SpeakWiseResult;
  privateTurn?: PrivateTurn;
  baselineCandidate?: boolean;
  priorId?: string | null;
};
const kinds: Record<string, number> = {
  READ_ALOUD: 1,
  DESCRIBE_PICTURE: 2,
  RESPOND_QUESTIONS: 3,
  RESPOND_USING_INFORMATION: 4,
  EXPRESS_OPINION: 5,
  LISTEN_AND_REPEAT: 6,
  TAKE_INTERVIEW: 7,
  IELTS_PART_1: 3,
  IELTS_PART_2: 8,
  IELTS_PART_3: 8,
};
const instructions: Record<number, string> = {
  2: 'Picture Description / 以教師提供的畫面事實核對，勿推測人物意圖。',
  3: 'Respond to Questions / 先直接回答，再給與問題相關的理由。',
  4: 'Respond Using Information / 逐一核對時間與地點，以題目提供資料為準。',
  5: 'Express an Opinion / 檢查立場、理由與例證的連結，勿單憑秒數評分。',
  7: 'Contextual Interview / 逐題送入當輪問題，聚焦個人行動與結果。',
  8: 'Extended Response / 單人延伸陳述，檢查論點、反方與整合。',
};
export function speakWiseKind(taskType: string) {
  return kinds[taskType] ?? 0;
}

export async function previousTurn(db: Store, attempt: Pick<Attempt, 'userId' | 'taskId' | 'questionIndex'>) {
  const { userId, taskId, questionIndex } = attempt;
  const prior = await db.attempt.findFirst({
    where: { userId, taskId, questionIndex, mode: 'PRACTICE', score: { isNot: null } },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      assessmentSnapshot: true,
      score: { select: { details: true } },
      reviews: { select: { id: true }, take: 1 },
    },
  });
  const result = speakWiseFromDetails(prior?.score?.details);
  const turn = (prior?.score?.details as { privateTurn?: PrivateTurn } | null)?.privateTurn;
  return {
    id: prior?.id ?? null,
    result,
    turn,
    reviewed: Boolean(prior?.reviews.length),
    questionVersion: (prior?.assessmentSnapshot as Saved | null)?.questionVersion,
  };
}

export async function evaluateSpeakWise(
  db: Store,
  ai: AiGateway,
  attempt: Attempt,
  answer: string,
  discussion: Array<{ question: string | null; studentText: string | null }>,
): Promise<SpeakWiseScore> {
  const saved = attempt.assessmentSnapshot as Saved;
  const kind = speakWiseKind(saved.taskType);
  const practice = attempt.mode === 'PRACTICE';
  const base = { version: '3.0' as const, kind };
  let model = 'speakwise-local',
    provider = 'local';
  const generate: Generate = async (system, payload) => {
    if (!ai.generateJson) throw new Error('Missing speaking AI provider');
    const reply = await ai.generateJson(system, payload);
    if (reply.provider === 'synthetic') throw new Error('Missing speaking AI provider');
    model = reply.model;
    provider = reply.provider;
    return reply.result;
  };
  function finish(speakWise: SpeakWiseResult, extra: Partial<SpeakWiseScore> = {}): SpeakWiseScore {
    const held = speakWise.status === 'retest' || speakWise.status === 'review';
    const overall = held
      ? null
      : speakWise.total !== undefined
        ? speakWise.total * 5
        : speakWise.match_percent !== undefined
          ? Math.round(speakWise.match_percent)
          : null;
    return {
      speakWise,
      provider,
      model,
      promptVersion: 'speakwise-v3',
      overall,
      dimensions: speakWise.scores ?? {},
      strengths: [],
      improvements: [],
      ...extra,
    };
  }
  const content = saved.content ?? {};
  if (kind === 1 || kind === 6) {
    const reference =
      kind === 6
        ? content.sentences?.find((s) => s.index === attempt.questionIndex + 1)?.text
        : (content.text ?? attempt.promptSnapshot?.split('\nCurrent question:\n').at(-1));
    return finish(matchWords(kind, reference ?? '', answer, practice));
  }
  if (!kind) return finish({ ...base, status: 'review', reason_zh: '請老師確認口說題型。' });
  const settings = readTeachingAiSettings(saved.aiSettings);
  const instruction =
    saved.taskType === 'IELTS_PART_3' ? 'Discussion / 僅評學生的發言。提問只當作上下文。' : instructions[kind];
  const context =
    instruction +
    '\n' +
    JSON.stringify({
      prompt: attempt.promptSnapshot,
      topic: content.topic,
      material: content.material,
      card: content.card,
      imageFacts: content.imageAlt,
      earlierQuestions:
        kind === 7
          ? content.questions
              ?.slice(0, attempt.questionIndex)
              .map((q) => q.text)
              .filter(Boolean)
          : undefined,
      teacherReference: saved.teacherReference ?? undefined,
      assessmentFocus: settings.scorePrompt || undefined,
    });
  const key = createHash('sha256')
    .update(JSON.stringify([context, saved.questionVersion]))
    .digest('hex');
  const baseline = await db.speakingBaseline.findUnique({ where: { userId: attempt.userId } });
  const prior = practice ? await previousTurn(db, attempt) : null;
  const same = prior && !prior.reviewed && prior.turn?.key === key ? prior : null;
  let priorTurn = same?.turn;
  if (
    practice &&
    saved.questionVersion &&
    prior?.questionVersion !== saved.questionVersion &&
    attempt.startedAt &&
    isScores(baseline?.scores)
  ) {
    const savedPreview = await db.speakingPreview.findFirst({
      where: {
        userId: attempt.userId,
        taskId: attempt.taskId,
        questionIndex: attempt.questionIndex,
        questionVersion: saved.questionVersion,
        createdAt: { lte: attempt.startedAt },
      },
    });
    if (savedPreview) {
      const { focus, level, student, afterRetry } = savedPreview.plan as unknown as Preview;
      priorTurn = {
        key,
        afterRetry,
        state: {
          task_key: eflTaskKey('speaking', context, baseline.scores),
          focus,
          level,
          last_score: baseline.scores[focus],
          last_hint: student.hint_zh,
          seen: [],
        },
      };
    }
  }
  const previous = priorTurn?.state;
  const continuing = same?.result?.status === 'ready' || same?.result?.status === 'retest';
  const round = (continuing ? (same.result?.round ?? previous?.seen.length ?? 0) : 0) + 1;
  const meta = practice ? { priorId: prior?.id ?? null, privateTurn: { key } } : {};
  if (same?.result?.status === 'review' && !same.reviewed) {
    return finish({ ...base, status: 'review', reason_zh: '這一題需由老師複核後再繼續。' }, meta);
  }
  if (previous?.seen.includes(answerHash(answer))) {
    return finish({ ...base, status: 'review', round, reason_zh: '收到相同作答，請老師確認錄音版本。' }, meta);
  }
  const task = discussion.length
    ? context + '\nQuestions: ' + JSON.stringify(discussion.map((row) => row.question))
    : context;
  const assessment = await assessEfl('speaking', task, answer, generate);
  if (assessment.status !== 'scored' || !assessment.scores) {
    if (practice && round >= 3)
      return finish({ ...base, status: 'review', round, reason_zh: '請老師檢視錄音及逐字稿。' }, meta);
    return finish(
      { ...base, ...assessment, round },
      assessment.status === 'retest' && priorTurn ? { ...meta, privateTurn: priorTurn } : meta,
    );
  }
  if (!practice || !baseline) {
    return finish({ ...base, ...assessment }, { ...meta, baselineCandidate: !baseline });
  }
  if (!isScores(baseline.scores)) throw new Error('Invalid speaking baseline');
  if (round >= 3 && assessment.primary?.length) {
    return finish(
      {
        ...base,
        ...assessment,
        status: 'review',
        round,
        selfCheck: priorTurn?.afterRetry,
        reason_zh: '本題三次作答仍需要協助，請老師檢視。',
      },
      meta,
    );
  }
  const turn = await coachEfl(
    {
      mode: 'speaking',
      task: context,
      baseline: baseline.scores,
      current: assessment.scores,
      answer,
      evidence: assessment.evidence,
      level_band: settings.levelBand,
      previous,
    },
    generate,
  );
  const { after_retry, next_state, ...visible } = turn;
  const selfCheck = priorTurn?.afterRetry ?? (turn.status === 'independent' ? after_retry : undefined);
  return finish(
    { ...base, ...assessment, ...visible, round, selfCheck },
    {
      ...meta,
      privateTurn: { key, state: next_state, afterRetry: next_state ? after_retry : undefined },
    },
  );
}

// Concurrent jobs must not spend two turns on the same previous hint.
export async function commitTurn(tx: Prisma.TransactionClient, attempt: Attempt, score: SpeakWiseScore) {
  if (score.priorId !== undefined) {
    const lock = [attempt.userId, attempt.taskId, attempt.questionIndex].join(':');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lock}))`;
    const current = await previousTurn(tx, attempt);
    if (score.priorId !== current.id) throw new Error('Previous speaking turn changed, retry scoring');
  }
  if (score.baselineCandidate && score.speakWise.scores) {
    const insert = await tx.speakingBaseline.createMany({
      data: { userId: attempt.userId, attemptId: attempt.id, scores: score.speakWise.scores },
      skipDuplicates: true,
    });
    score.speakWise.baseline = Boolean(insert.count);
  }
}
