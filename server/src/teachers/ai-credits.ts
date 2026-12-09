import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

export const noCreditMessage = '老師的 AI 批改與建議次數已用完，請聯絡管理員儲值。';

export async function reserveCredits(tx: Prisma.TransactionClient, teacherId: number, count: number) {
  const [teacher] = await tx.$queryRaw<{ role: string; ai_credits: number }[]>
    `SELECT role, ai_credits FROM teachers WHERE id = ${teacherId} FOR UPDATE`;
  if (teacher?.role === 'admin') return Array<string | null>(count).fill(null);
  if (!teacher || teacher.role !== 'teacher') return [];
  const now = new Date();
  await tx.teacherCreditHold.deleteMany({ where: { teacherId, expiresAt: { lte: now } } });
  const held = await tx.teacherCreditHold.count({ where: { teacherId } });
  const available = Math.max(0, Math.min(count, teacher.ai_credits - held));
  const ids = Array.from({ length: available }, () => randomUUID());
  if (ids.length) await tx.teacherCreditHold.createMany({
    data: ids.map(id => ({ id, teacherId, expiresAt: new Date(now.getTime() + 600000) })),
  });
  return ids;
}

export async function reserveCredit(tx: Prisma.TransactionClient, teacherId: number) {
  const [id] = await reserveCredits(tx, teacherId, 1);
  if (id === undefined) throw new BadRequestException({ statusCode: 400, code: 'AI_CREDITS_EXHAUSTED', message: noCreditMessage });
  return id;
}

export async function spendCredit(tx: Prisma.TransactionClient, teacherId: number, id: string | null) {
  if (id === null) return;
  await tx.$queryRaw`SELECT id FROM teachers WHERE id = ${teacherId} FOR UPDATE`;
  const used = await tx.teacherCreditHold.deleteMany({ where: { id, teacherId, expiresAt: { gt: new Date() } } });
  if (!used.count) throw new ConflictException('AI 請求已逾時，請重試');
  await tx.teacher.update({ where: { id: teacherId }, data: { aiCredits: { decrement: 1 } } });
}

export async function checkWritingActivityCredit(tx: Prisma.TransactionClient, sessionId: number, teacherId: number) {
  const [available] = await tx.$queryRaw<{ ok: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM writing_activity_charges WHERE session_id=s.id)
      OR CASE WHEN c.activity_credits IS NOT NULL THEN c.activity_credits > 0
              ELSE t.role='admin' OR t.ai_credits > (SELECT count(*) FROM teacher_credit_holds h WHERE h.teacher_id=t.id AND h.expires_at > now()) END AS ok
    FROM exam_sessions s JOIN teachers t ON t.id=${teacherId} LEFT JOIN classes c ON c.id=s.class_id WHERE s.id=${sessionId}`;
  if (!available?.ok) throw new BadRequestException('寫作活動額度不足，請聯絡管理員加值。');
}

// Called inside the same transaction that saves the first successful AI result.
export async function chargeWritingActivity(tx: Prisma.TransactionClient, sessionId: number, teacherId: number) {
  const inserted = await tx.$executeRaw`INSERT INTO writing_activity_charges(session_id, teacher_id)
    VALUES (${sessionId}, ${teacherId}) ON CONFLICT (session_id) DO NOTHING`;
  if (!inserted) return;
  const [wallet] = await tx.$queryRaw<{ id: number; remaining: number | null }[]>
    `SELECT c.id,c.activity_credits AS remaining FROM classes c JOIN exam_sessions s ON s.class_id=c.id WHERE s.id=${sessionId} FOR UPDATE OF c`;
  if (wallet && wallet.remaining !== null) {
    if (wallet.remaining < 1) throw new BadRequestException('班級寫作活動額度不足，請聯絡管理員加值。');
    await tx.$executeRaw`UPDATE classes SET activity_credits=activity_credits-1 WHERE id=${wallet.id}`;
  } else await spendCredit(tx, teacherId, await reserveCredit(tx, teacherId));
}
