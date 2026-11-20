import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { TeacherActor } from '../auth/access';
import { ensureSessionAccess } from '../auth/session-access';

type Cursor = { at: string; source: number; id: number };
function parseCursor(value?: string): Cursor | null {
  if (!value) return null;
  try {
    if (value.length > 300) throw new Error();
    const cursor = JSON.parse(Buffer.from(value, 'base64url').toString()) as Cursor;
    if (!Number.isInteger(cursor.id) || cursor.id < 1 || ![0, 1, 2].includes(cursor.source) || new Date(cursor.at).toISOString() !== cursor.at) throw new Error();
    return cursor;
  } catch { throw new BadRequestException('Invalid version cursor'); }
}
export function versionCutoff(field: string, source: number, cursor: Cursor | null): object {
  if (!cursor) return {};
  const at = new Date(cursor.at);
  return { OR: [{ [field]: { lt: at } }, ...(source < cursor.source ? [{ [field]: at }] : source === cursor.source ? [{ [field]: at, id: { lt: cursor.id } }] : [])] };
}
export async function writingVersions(db: PrismaService, actor: TeacherActor, sessionId: number, questionId: number, encodedCursor?: string) {
  const cursor = parseCursor(encodedCursor);
  await ensureSessionAccess(db, actor, sessionId);
  const answer = await db.answer.findUnique({ where: { sessionId_questionId: { sessionId, questionId } }, select: { id: true, content: true, aiScore: true, aiFeedback: true, aiModel: true } });
  if (!answer) throw new NotFoundException('Answer not found');
  const base = { sessionId, questionId };
  const [snapshots, revisions, scores] = await Promise.all([
    db.writingSnapshot.findMany({ where: { ...base, ...versionCutoff('capturedAt', 0, cursor) } as Prisma.WritingSnapshotWhereInput, orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }], take: 51, select: { id: true, capturedAt: true, snapshotType: true, content: true, serverRecorded: true, recordedScore: true, recordedFeedback: true, recordedModel: true } }),
    db.aiRevisionAttempt.findMany({ where: { ...base, ...versionCutoff('createdAt', 1, cursor) } as Prisma.AiRevisionAttemptWhereInput, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 51, select: { id: true, createdAt: true, inputContent: true, feedback: true, status: true, model: true } }),
    db.aiUsageLog.findMany({ where: { ...base, featureType: 'ai_score', aiResponse: { not: null }, ...versionCutoff('createdAt', 2, cursor) } as Prisma.AiUsageLogWhereInput, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 51, select: { id: true, createdAt: true, inputContent: true, aiResponse: true } }),
  ]);
  const rows = [
    ...snapshots.map(row => ({ key: `snapshot:${row.id}`, id: row.id, rank: 0, at: row.capturedAt.toISOString(), source: row.serverRecorded ? row.snapshotType : `snapshot:${row.snapshotType}`, content: row.content ?? '', feedback: row.serverRecorded ? row.recordedFeedback : null, score: row.serverRecorded && row.recordedScore != null ? Number(row.recordedScore) : null, model: row.serverRecorded ? row.recordedModel : null })),
    ...revisions.map(row => ({ key: `revision:${row.id}`, id: row.id, rank: 1, at: row.createdAt.toISOString(), source: `revision:${row.status}`, content: row.inputContent, feedback: row.feedback, score: null, model: row.model })),
    ...scores.map(row => ({ key: `score:${row.id}`, id: row.id, rank: 2, at: row.createdAt.toISOString(), source: 'score', content: row.inputContent ?? '', feedback: row.aiResponse, score: null, model: null })),
  ].sort((a, b) => b.at.localeCompare(a.at) || b.rank - a.rank || b.id - a.id);
  const page = rows.slice(0, 50), last = page.at(-1);
  return { current: { key: 'current', at: null, source: 'current', content: answer.content ?? '', feedback: answer.aiFeedback, score: answer.aiScore === null ? null : Number(answer.aiScore), model: answer.aiModel },
    items: page.map(({ id: _id, rank: _rank, ...row }) => row),
    nextCursor: rows.length > 50 && last ? Buffer.from(JSON.stringify({ at: last.at, source: last.rank, id: last.id })).toString('base64url') : null,
  };
}
