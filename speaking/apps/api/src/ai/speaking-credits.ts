import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

type Tx = Prisma.TransactionClient;
export type SpeakingCreditHold = { operation: string; teacherId: string; claimId: string; classId?: string | null };
type CreditError = 'SPEAKING_CREDITS_EXHAUSTED' | 'SPEAKING_CREDIT_OWNER_REQUIRED';
export class SpeakingCreditError extends ForbiddenException {
  constructor(readonly creditCode: CreditError) {
    super({ code: creditCode, message: creditCode === 'SPEAKING_CREDITS_EXHAUSTED'
      ? 'The teacher has no available Speaking scoring credits.'
      : 'This attempt has no assigned teacher for Speaking scoring.' });
  }
}

async function creditOwner(tx: Tx, attemptId: string) {
  const attempt = await tx.attempt.findUniqueOrThrow({
    where: { id: attemptId }, select: {
      classId: true, sessionId: true, practiceActivityId: true,
      task: { select: { isOfficial: true, exam: { select: { createdBy: true } } } },
    },
  });
  const activity = attempt.sessionId ?? attempt.practiceActivityId;
  const operation = activity ? `activity:session:${activity}` : `activity:attempt:${attemptId}`;
  const classId = attempt.classId ?? (attempt.sessionId ? (await tx.examSession.findUnique({ where: { id: attempt.sessionId }, select: { classId: true } }))?.classId : null);
  if (classId) {
    const classroom = await tx.speakingClass.findFirst({
      where: {
        id: classId,
        deletedAt: null,
        teacher: { deletedAt: null },
        OR: [
          { teacher: { role: 'TEACHER' } },
          { teacher: { role: 'ADMIN' }, activityCredits: { not: null } },
        ],
      },
      select: { teacherId: true },
    });
    if (classroom) return { teacherId: classroom.teacherId, operation, classId };
  }
  const creator = attempt.task.exam.createdBy;
  if (creator && !attempt.task.isOfficial) {
    const author = await tx.user.findFirst({ where: { id: creator, role: 'TEACHER', deletedAt: null }, select: { id: true } });
    if (author) return { teacherId: author.id, operation, classId: null };
  }
  throw new SpeakingCreditError('SPEAKING_CREDIT_OWNER_REQUIRED');
}

export async function checkSpeakingCredit(tx: Tx, attemptId: string) {
  const owner = await creditOwner(tx, attemptId);
  await checkBalance(tx, owner);
  return owner;
}

async function checkBalance(tx: Tx, owner: { teacherId: string; operation: string; classId?: string | null }) {
  if (owner.classId) {
    const [wallet] = await tx.$queryRaw<{ remaining: number | null }[]>`SELECT activity_credits AS remaining FROM speaking_classes WHERE id=${owner.classId}::uuid FOR UPDATE`;
    if (wallet && wallet.remaining !== null) {
      const paid = await tx.speakingCreditUse.findUnique({ where: { operation: owner.operation } });
      if (paid?.spentAt) return 'paid';
      if (wallet.remaining < 1) throw new SpeakingCreditError('SPEAKING_CREDITS_EXHAUSTED');
      return 'class';
    }
  }
  const [teacher] = await tx.$queryRaw<{ speakingCredits: number }[]>
    `SELECT "speakingCredits" FROM users WHERE id = ${owner.teacherId}::uuid AND role = 'TEACHER' AND "deletedAt" IS NULL FOR UPDATE`;
  if (!teacher) throw new SpeakingCreditError('SPEAKING_CREDIT_OWNER_REQUIRED');
  const receipt = await tx.speakingCreditUse.findUnique({ where: { operation: owner.operation } });
  if (receipt?.spentAt) return 'paid';
  const held = await tx.speakingCreditUse.count({ where: { teacherId: owner.teacherId, spentAt: null, expiresAt: { gt: new Date() } } });
  if (held >= teacher.speakingCredits) throw new SpeakingCreditError('SPEAKING_CREDITS_EXHAUSTED');
  return 'teacher';
}

export async function prepareSpeakingCharge(tx: Tx, attemptId: string): Promise<SpeakingCreditHold> {
  return { ...await checkSpeakingCredit(tx, attemptId), claimId: randomUUID() };
}

export async function spendSpeakingCredit(tx: Tx, hold: SpeakingCreditHold) {
  const source = await checkBalance(tx, hold);
  if (source === 'paid') return;
  const now = new Date();
  const receipt = await tx.speakingCreditUse.createMany({ data: { teacherId: hold.teacherId, operation: hold.operation, claimId: hold.claimId, spentAt: now, expiresAt: now }, skipDuplicates: true });
  if (!receipt.count) return;
  if (source === 'class') await tx.$executeRaw`UPDATE speaking_classes SET activity_credits=activity_credits-1 WHERE id=${hold.classId}::uuid`;
  else await tx.user.update({ where: { id: hold.teacherId }, data: { speakingCredits: { decrement: 1 } } });
}

// A paper may have one worker per recording. Only the final scorable result settles it.
export async function settleSpeakingAssessment(tx: Tx, attempt: { id: string; sessionId?: string | null; practiceActivityId?: string | null }, charge?: SpeakingCreditHold) {
  const activityId = attempt.sessionId ?? attempt.practiceActivityId;
  if (activityId) {
    await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id=${activityId}::uuid FOR UPDATE`;
    const scope = attempt.sessionId ? { sessionId: activityId } : { practiceActivityId: activityId };
    const waiting = await tx.recording.count({ where: {
      scoreRequestedAt: { not: null }, attempt: { ...scope, score: null },
      OR: [{ error: null }, { error: { notIn: ['BLANK','TOO_SHORT','NO_VALID_ANSWER'] } }],
    } });
    if (waiting || !await tx.score.count({ where: { attempt: scope, overall: { not: null } } })) return;
  } else if (!charge) return;
  await spendSpeakingCredit(tx, charge ?? await prepareSpeakingCharge(tx, attempt.id));
}
