import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma, type WritingEflTrail } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../prisma/prisma.service';
import { chargeWritingActivity, checkWritingActivityCredit } from '../teachers/ai-credits';
import { ENGLISH, eflTask, eflModel, type EflQuestion } from './efl-model';
import {
  AXES,
  assessEfl,
  coachEfl,
  isScores,
  routeEfl,
  type Assessment,
  type Scores,
  type Turn,
} from './toolkit';

type Status = Turn['status'] | 'completed' | 'new';
export type Draft = {
  answer: string;
  createdAt: string;
  source: 'ai' | 'teacher' | 'baseline' | 'student';
  status: Status;
  reason?: string;
  scores?: Scores;
  evidence?: Assessment['evidence'];
  primary?: Assessment['primary'];
  secondary?: Assessment['secondary'];
  total?: number;
  teacherId?: number;
  models?: string[];
  promptVersion?: string;
} & Partial<Omit<Turn, 'status'>>;
type Context = {
  session: { id: number; studentId: number; status: string; exam: { createdBy: number } };
  questions: EflQuestion[];
  levelBand?: string;
};
const finished = (status?: string) => status === 'independent' || status === 'completed';
const drafts = (record?: WritingEflTrail | null) => (record?.history as unknown as Draft[] | undefined) ?? [];
const locked = () => new ConflictException('作答狀態已變更或正在評分，請稍後再試。');

export function projectEfl(
  ctx: Context,
  records: WritingEflTrail[],
  baseline: Scores | undefined,
  teacher: boolean,
) {
  const first = ctx.questions.find((q) => ENGLISH.has(q.type))?.id;
  const items = ctx.questions.map((q) => {
    const record = records.find((t) => t.questionId === q.id);
    const history = drafts(record);
    const last = history.at(-1);
    const responses = history.filter((h) => h.answer && h.source !== 'teacher');
    const showMarks = finished(record?.status) && !!last?.answer;
    const feedback =
      last?.answer && last.source !== 'teacher'
        ? (history.at(-2)?.after_retry ?? (last.status === 'independent' ? last.after_retry : undefined))
        : undefined;
    return {
      questionId: q.id,
      preTest: first === q.id,
      efl: ENGLISH.has(q.type),
      status: last?.action === 'independent' && !last.answer ? 'independent' : (record?.status ?? 'new'),
      round: responses.length,
      scaffolds: [],
      grade: finished(record?.status) ? { rows: [], level: '' } : null,
      ...(last?.status === 'ready'
        ? { student: last.student, ...(teacher ? { focus: last.focus, level: last.level } : {}) }
        : {}),
      ...(feedback ? { selfCheck: feedback } : {}),
      ...(last?.reason ? { reason: last.reason } : {}),
      ...(showMarks && last?.scores
        ? { scores: last.scores, total: last.total, primary: last.primary, secondary: last.secondary }
        : {}),
      ...(teacher ? { history: history.map(({ next_state: _private, ...item }) => item) } : {}),
    };
  });
  const i = items.findIndex((item) => !item.grade);
  return {
    policy: 'efl-v2',
    threshold: 4,
    levelBand: ctx.levelBand ?? 'A2',
    items,
    current: i < 0 ? items.length : i,
    ...(teacher || items.some((item) => item.preTest && item.grade) ? { baseline } : {}),
  };
}

export async function saveBaseline(
  tx: Prisma.TransactionClient,
  studentId: number,
  sessionId: number,
  questionId: number,
  scores: Scores,
) {
  // Multiple courses may submit their first pretest at the same time. Never update the winner.
  await tx.writingBaseline.createMany({
    data: [{ studentId, sessionId, questionId, scores }],
    skipDuplicates: true,
  });
}

export function formalFeedback(result: Assessment) {
  if (!result.scores) return result.reason_zh || (result.status === 'retest' ? '請補測' : '請老師複核');
  const labels = { A: '內容發展', B: '語言複雜度', C: '語言準確度', D: '語用適切性' };
  return [
    '英語四向度評分　' + result.total + ' / 20',
    ...AXES.map((k) => {
      const proof = result.evidence?.[k];
      return (
        k +
        ' ' +
        labels[k] +
        '　' +
        result.scores![k] +
        ' / 5' +
        (proof ? '\n「' + proof.quote + '」' + proof.why_zh : '')
      );
    }),
  ].join('\n\n');
}

export async function eflView(db: PrismaService, ctx: Context, teacher = false) {
  const [records, baseline] = await Promise.all([
    db.writingEflTrail.findMany({ where: { sessionId: ctx.session.id } }),
    db.writingBaseline.findUnique({ where: { studentId: ctx.session.studentId } }),
  ]);
  return projectEfl(ctx, records, isScores(baseline?.scores) ? baseline.scores : undefined, teacher);
}

export async function decideDraft(args: {
  q: EflQuestion;
  answer: string;
  baseline?: Scores;
  first: boolean;
  history: Draft[];
  levelBand?: string;
  client: ReturnType<typeof eflModel>;
}): Promise<Draft> {
  const { q, answer, first, history, client, baseline } = args;
  const createdAt = new Date().toISOString();
  if (!ENGLISH.has(q.type)) return { createdAt, answer, status: 'completed', source: 'student' };
  const task = eflTask(q);
  const draft = {
    createdAt,
    answer,
    source: answer ? ('ai' as const) : ('baseline' as const),
    models: client.models,
    promptVersion: 'efl-v2',
  };
  if (!task || task.length > 4000) {
    if (!answer) throw new BadRequestException('無法提供預覽，請老師確認題目。');
    return { ...draft, status: 'review', reason: '請老師檢查題目，須提供 1～4000 字元的情境。' };
  }
  const reset = history.findLastIndex((turn) => turn.source === 'teacher');
  const cycle = history.slice(reset + 1);
  const previous = cycle.findLast((h) => h.next_state)?.next_state;
  const assessment = answer ? await assessEfl('writing', task, answer, client.generate) : undefined;
  if (assessment && assessment.status !== 'scored') {
    return { ...draft, status: assessment.status, reason: assessment.reason_zh };
  }
  const data = {
    ...draft,
    ...(assessment?.scores ? { ...routeEfl(assessment.scores), evidence: assessment.evidence } : {}),
  };
  if (first || (data.scores && cycle.filter((h) => h.answer).length >= 2))
    return { ...data, status: 'completed' };
  if (!baseline) throw new ConflictException('請先完成英語前測。');
  const coach = await coachEfl(
    {
      mode: 'writing',
      task,
      answer,
      baseline,
      current: assessment?.scores,
      previous,
      evidence: assessment?.evidence,
      level_band: args.levelBand,
    },
    client.generate,
  );
  if (!answer && coach.status !== 'ready') {
    if (coach.status === 'independent') return { ...data, status: 'new', level: 0, action: 'independent' };
    throw new BadRequestException('暫時無法提供作答前提示，請先自行作答。');
  }
  // A rejected coaching hint does not invalidate an already verified assessment.
  if (data.scores && coach.status === 'review') return { ...data, status: 'completed' };
  return { ...data, ...coach, reason: coach.reason_zh };
}

export async function eflSubmit(
  db: PrismaService,
  ctx: Context,
  questionId: number,
  content: string,
  preview = false,
) {
  const { session, questions } = ctx;
  const sessionId = session.id;
  const q = questions.find((x) => x.id === questionId);
  if (!q || session.status !== 'in_progress') throw new BadRequestException('無法送出此題。');
  const answer = preview ? '' : content.trim();
  if (!preview && (!answer || answer.length > 16000))
    throw new BadRequestException('請輸入作答，最多 16,000 字元。');
  const first = questions.find((x) => ENGLISH.has(x.type))?.id === questionId;
  const lease = randomUUID();
  const key = { sessionId, questionId };
  const { history, baseline } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${sessionId} FOR UPDATE`;
    const active = await tx.examSession.findFirst({ where: { id: sessionId, status: 'in_progress' } });
    if (!active) throw locked();
    const records = await tx.writingEflTrail.findMany({ where: { sessionId } });
    const prior = records.find((t) => t.questionId === questionId);
    if (questions.find((x) => !finished(records.find((r) => r.questionId === x.id)?.status))?.id !== questionId)
      throw new ConflictException('請依序完成活動。');
    if (prior?.status === 'review' || (prior?.expiresAt && prior.expiresAt > new Date())) throw locked();
    const history = drafts(prior);
    const saved = await tx.answer.findUnique({ where: { sessionId_questionId: key }, select: { content: true } });
    if (!preview && saved?.content?.trim() !== answer) throw new ConflictException('請先儲存最新作答再送出。');
    if (preview && (first || !ENGLISH.has(q.type) || history.length || saved?.content?.trim()))
      throw new BadRequestException('此題無法預覽提示。');
    const base = await tx.writingBaseline.findUnique({ where: { studentId: session.studentId } });
    if (ENGLISH.has(q.type)) await checkWritingActivityCredit(tx, sessionId, session.exam.createdBy);
    const claim = { lease, expiresAt: new Date(Date.now() + 135000) };
    await tx.writingEflTrail.upsert({
      where: { sessionId_questionId: key },
      create: { ...key, ...claim },
      update: claim,
    });
    return { history, baseline: isScores(base?.scores) ? base.scores : undefined };
  });
  try {
    const draft = await decideDraft({
      q,
      answer,
      first,
      history,
      baseline,
      levelBand: ctx.levelBand,
      client: eflModel(),
    });
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${sessionId} FOR UPDATE`;
      const claimed = await tx.writingEflTrail.updateMany({
        where: { ...key, lease, session: { status: 'in_progress' } },
        data: {
          lease: null,
          expiresAt: null,
          status: draft.status,
          history: [...history, draft] as unknown as Prisma.InputJsonValue,
        },
      });
      if (!claimed.count) throw locked();
      if (first && draft.scores) await saveBaseline(tx, session.studentId, sessionId, questionId, draft.scores);
      if (draft.scores || draft.student) await chargeWritingActivity(tx, sessionId, session.exam.createdBy);
    });
  } catch (err) {
    await db.writingEflTrail.updateMany({ where: { ...key, lease }, data: { lease: null, expiresAt: null } });
    if (err instanceof BadRequestException || err instanceof ConflictException) throw err;
    throw new ServiceUnavailableException('評分暫時無法完成，已保留作答。請稍後重試。');
  }
  return eflView(db, ctx);
}

export async function teacherDecision(
  db: PrismaService,
  ctx: Context,
  questionId: number,
  teacherId: number,
  reason: string,
  scores?: Scores,
) {
  const { session, questions } = ctx;
  if (!reason?.trim() || reason.length > 1500 || (scores !== undefined && !isScores(scores)))
    throw new BadRequestException('請填寫複核理由及有效的四項整數分數。');
  const sessionId = session.id;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${sessionId} FOR UPDATE`;
    const key = { sessionId, questionId };
    const record = await tx.writingEflTrail.findUnique({ where: { sessionId_questionId: key } });
    const history = drafts(record);
    const answer = history.at(-1)?.answer;
    if (!answer || record?.status !== 'review') throw locked();
    const entry: Draft = {
      source: 'teacher',
      teacherId,
      answer,
      reason: reason.trim(),
      createdAt: new Date().toISOString(),
      status: scores ? 'completed' : 'retest',
      ...(scores ? routeEfl(scores) : {}),
    };
    await tx.writingEflTrail.update({
      where: { sessionId_questionId: key },
      data: { status: entry.status, history: [...history, entry] as unknown as Prisma.InputJsonValue },
    });
    if (scores && questions.find((x) => ENGLISH.has(x.type))?.id === questionId)
      await saveBaseline(tx, session.studentId, sessionId, questionId, scores);
  });
  return eflView(db, ctx, true);
}

export async function formalDecision(
  db: PrismaService,
  session: { id: number; studentId: number; status: string },
  questionId: number,
  teacherId: number,
  reason: string,
  scores?: Scores,
) {
  if (
    !reason?.trim() ||
    reason.length > 1500 ||
    !isScores(scores) ||
    !['submitted', 'graded'].includes(session.status)
  )
    throw new BadRequestException('請確認場次，填寫複核理由及四項分數。');
  const key = { sessionId: session.id, questionId };
  const result: Assessment = { status: 'scored', ...routeEfl(scores) };
  await db.$transaction(async (tx) => {
    const original = await tx.answer.findUnique({ where: { sessionId_questionId: key } });
    if (!original?.content?.trim()) throw new BadRequestException('空白作答須另行補測。');
    const claim = await tx.answer.updateMany({
      where: { ...key, aiModel: { in: ['efl-v2:review', 'efl-v2:retest'] } },
      data: {
        aiModel: 'efl-v2:teacher',
        gradingTeacherId: teacherId,
        aiScore: result.total! * 5,
        aiFeedback: formalFeedback(result) + '\n\n教師複核　' + reason.trim(),
        rubricSubscores: scores,
      },
    });
    if (!claim.count) throw locked();
    const entry: Draft = {
      ...routeEfl(scores),
      answer: original.content,
      status: 'completed',
      source: 'teacher',
      teacherId,
      reason: reason.trim(),
      createdAt: new Date().toISOString(),
    };
    const previous = await tx.writingEflTrail.findUnique({ where: { sessionId_questionId: key } });
    const history = [...drafts(previous ?? undefined), entry] as unknown as Prisma.InputJsonValue;
    await tx.writingEflTrail.upsert({
      where: { sessionId_questionId: key },
      create: { ...key, status: 'completed', history },
      update: { status: 'completed', history },
    });
    await saveBaseline(tx, session.studentId, session.id, questionId, scores);
  });
  return { ok: true };
}
