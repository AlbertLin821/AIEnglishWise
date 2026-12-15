import type { PrismaService } from './prisma/prisma.service.js';

export async function staffSummary(db: PrismaService, actor: { id: string; role: string }, rooms: string[]) {
  const admin = actor.role.toLowerCase() === 'admin';
  const now = new Date();
  const day = 86400000;
  const offset = 8 * 3600000;
  const start = new Date(Math.floor((now.getTime() + offset) / day) * day - offset - 6 * day);
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: new Date(start.getTime() + i * day + offset).toISOString().slice(0, 10),
    total: 0,
    done: 0,
  }));
  const ids = rooms;
  const classFilter = { in: ids };
  const [empty, roster, resets, plans, progress] = await Promise.all([
    db.speakingClass.count({ where: { id: classFilter, activityCredits: 0 } }),
    db.classMember.findMany({
      where: { classId: classFilter, removedAt: null, user: { deletedAt: null } },
      select: { userId: true },
      distinct: ['userId'],
    }),
    admin ? db.studentPasswordRequest.count({ where: { status: 'pending' } }) : null,
    db.adaptivePlan.count({ where: { room: { in: rooms } } }),
    db.$queryRaw<{ started: number; finished: number; review: number; up: number; down: number; same: number }[]>`
 WITH history AS (
 SELECT jsonb_array_length(r.history) AS n, jsonb_array_length(p.steps) AS required,
 r.history->0->>'level' AS first_level,r.history->-1->>'level' AS last_level,
 r.history @> '[{"overall":null}]'::jsonb AS needs_review
 FROM adaptive_records r JOIN adaptive_plans p ON p.id=r.plan
 WHERE p.room=ANY(${rooms}::text[]) AND jsonb_array_length(r.history)>0
 ), changes AS (
 SELECT *,array_position(ARRAY['Below A1','A1','A2','B1','B2','C1','C2'],last_level) -
 array_position(ARRAY['Below A1','A1','A2','B1','B2','C1','C2'],first_level) AS delta FROM history
 )
 SELECT count(*)::int AS started,count(*) FILTER(WHERE n>=required)::int AS finished,
 count(*) FILTER(WHERE needs_review)::int AS review,
 count(*) FILTER(WHERE n>=required AND NOT needs_review AND delta>0)::int AS up,
 count(*) FILTER(WHERE n>=required AND NOT needs_review AND delta<0)::int AS down,
 count(*) FILTER(WHERE n>=required AND NOT needs_review AND delta=0)::int AS same FROM changes`,
  ]);
  const common = {
    admin,
    asOf: now,
    days,
    classes: ids.length,
    students: roster.length,
    empty,
    resets,
    plans,
    progress: progress[0],
  };
  const scope = admin ? {} : { attempt: { classId: classFilter } };
  const [rows, reviews, live, publications, waiting, bank] = await Promise.all([
    db.recording.findMany({
      where: { ...scope, createdAt: { gte: start, lte: now }, status: { not: 'UPLOADING' } },
      select: { createdAt: true, status: true, durationMs: true },
    }),
    db.recordingRun.count({
      where: { status: 'REVIEW_REQUIRED', ...(admin ? {} : { userId: { in: roster.map((x) => x.userId) } }) },
    }),
    db.examSession.count({
      where: { status: 'IN_PROGRESS', endsAt: { gt: now }, ...(admin ? {} : { classId: classFilter }) },
    }),
    db.examPublication.count({ where: { active: true, classId: classFilter, exam: { archivedAt: null } } }),
    db.recording.count({
      where: {
        ...scope,
        scoreRequestedAt: { not: null },
        status: { not: 'FAILED' },
        attempt: { ...(admin ? {} : { classId: classFilter }), score: null },
      },
    }),
    db.exam.findMany({
      where: {
        archivedAt: null,
        copyState: 'complete',
        ...(admin ? {} : { OR: [{ classId: classFilter }, { createdBy: actor.id }] }),
      },
      select: { type: true, _count: { select: { tasks: true } } },
    }),
  ]);
  let failed = 0,
    minutes = 0;
  for (const r of rows) {
    const bucket = days[Math.floor((r.createdAt.getTime() - start.getTime()) / day)]!;
    bucket.total++;
    if (r.status === 'TRANSCRIBED') bucket.done++;
    if (r.status === 'FAILED') failed++;
    else minutes += r.durationMs;
  }
  const types: Record<string, number> = {};
  for (const b of bank) types[b.type] = (types[b.type] ?? 0) + b._count.tasks;
  return {
    ...common,
    live,
    reviews,
    publications,
    waiting,
    failed,
    minutes: Math.round(minutes / 6000) / 10,
    inventory: types,
  };
}
