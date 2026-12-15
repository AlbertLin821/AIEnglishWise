import type { PrismaService } from './prisma/prisma.service';
import { teacherSessionWhere } from './auth/session-access';
export async function staffSummary(db: PrismaService, actor: { id: number; role: string }, rooms: string[]) {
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
  const ids = rooms.map(Number);
  const classFilter = { in: ids };
  const [empty, roster, resets, plans, progress] = await Promise.all([
    db.class.count({ where: { id: classFilter, activityCredits: 0 } }),
    db.studentClass.findMany({
      where: { classId: classFilter, removedAt: null, student: { deletedAt: null } },
      select: { studentId: true },
      distinct: ['studentId'],
    }),
    admin ? db.studentPasswordResetRequest.count({ where: { status: 'pending' } }) : null,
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
  const scope = await teacherSessionWhere(db, actor);
  const [rows, reviews, publications, bank] = await Promise.all([
    db.examSession.findMany({
      where: { ...scope, status: { in: ['submitted', 'graded'] }, submittedAt: { gte: start, lte: now } },
      select: { submittedAt: true, status: true },
    }),
    db.examSession.count({ where: { ...scope, reviewStatus: 'open', reviewRequestedAt: { not: null } } }),
    db.exam.count({
      where: {
        deletedAt: null,
        status: 'published',
        examClasses: { some: { classId: classFilter } },
        OR: [{ kind: 'practice' }, { endTime: { gte: now } }],
      },
    }),
    db.exam.findMany({
      where: {
        deletedAt: null,
        ...(admin ? {} : { OR: [{ createdBy: actor.id }, { examClasses: { some: { classId: classFilter } } }] }),
      },
      select: { kind: true, status: true },
    }),
  ]);
  for (const row of rows) {
    const bucket = days[Math.floor((row.submittedAt!.getTime() - start.getTime()) / day)]!;
    bucket.total++;
    if (row.status === 'graded') bucket.done++;
  }
  return {
    ...common,
    reviews,
    publications,
    inventory: {
      draft: bank.filter((e) => e.status === 'draft').length,
      published: bank.filter((e) => e.status === 'published').length,
      closed: bank.filter((e) => e.status === 'closed').length,
    },
  };
}
