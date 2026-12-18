import type { Prisma } from '@prisma/client';
import { speakWiseFromDetails, cafpFromDetails, speakingExamName, type Locale } from '@speakingwise/shared';
import { gradeBookScore, latestReview, publicCafp } from '../common/public-score.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const pageSize = 50;
const identity = {
  id: true, sessionId: true, mode: true, userId: true, task: { select: { examId: true } },
} satisfies Prisma.AttemptSelect;
const answer = {
  ...identity, startedAt: true, taskId: true, questionIndex: true, status: true,
  task: { select: { examId: true, title: true, exam: { select: { name: true } } } },
  user: { select: { name: true, email: true, archivedEmail: true, deletedAt: true } },
  score: { select: { overall: true, details: true } }, reviews:latestReview,
} satisfies Prisma.AttemptSelect;
type Identity = Prisma.AttemptGetPayload<{ select: typeof identity }>;
type Answer = Prisma.AttemptGetPayload<{ select: typeof answer }>;
type RunFilter = { classId: string; scope: Prisma.AttemptWhereInput; where: Prisma.AttemptWhereInput };
type SavedItem = {
  task?: { title?: string };
  units?: { index: number }[];
  skipped?: number[];
};

function key(row: Identity) {
  return row.mode === 'EXAM' && row.sessionId
    ? [row.sessionId, row.userId, row.task.examId].join(':')
    : row.id;
}

async function indexRuns(db: PrismaService, where: Prisma.AttemptWhereInput) {
  const rows = await db.attempt.findMany({ where, select: identity, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }] });
  const runs = new Map<string, Identity>();
  for (const row of rows) {
    const id = key(row);
    if (!runs.has(id)) runs.set(id, row);
  }
  return [...runs.values()];
}

function validScore(score: {overall:number|null;details:unknown} | null) {
  if (!score || (score.details as { provider?: string } | null)?.provider === 'synthetic') return null;
  const cafp = cafpFromDetails(score.details);
  const sw = speakWiseFromDetails(score.details);
  const value = sw?.total ?? sw?.match_percent ?? cafp?.overall ?? score.overall;
  const scale = sw?.total !== undefined ? 20 : cafp ? 5 : 100;
  if (score.overall == null || value == null || !Number.isFinite(value) || value < 0 || value > scale) return null;
  return {
    value, scale,
    display: {
      overall: score.overall,
      details: sw ? {speakWise:sw} : cafp ? { cafp: publicCafp(cafp) } : null,
    },
  };
}

async function loadRuns(db: PrismaService, { classId, scope }: RunFilter, runs: Identity[]) {
  if (!runs.length) return [];
  const sessions: string[] = [], singles: string[] = [];
  for (const row of runs) {
    if (row.mode === 'EXAM' && row.sessionId) sessions.push(row.sessionId);
    else singles.push(row.id);
  }
  // A date filter selects runs. Reapply class access to every answer, including those across midnight.
  const [answers, papers] = await Promise.all([
    db.attempt.findMany({
      where: { AND: [scope, { OR: [{ mode: 'EXAM', sessionId: { in: sessions } }, { id: { in: singles } }] }] },
      select: answer, orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    }),
    sessions.length ? db.examSession.findMany({
      where: { id: { in: sessions }, mode: 'EXAM', classId },
      select: {
        id: true, userId: true, examId: true, startedAt: true, submittedAt: true,
        items: { select: { taskId: true, order: true, state: true, task: { select: { title: true } } } },
      },
    }) : [],
  ]);
  const byPaper = new Map(papers.map(paper => [[paper.id, paper.userId, paper.examId].join(':'), paper]));
  const byRun = new Map<string, Answer[]>();
  for (const row of answers) {
    const id = key(row);
    const group = byRun.get(id);
    if (group) group.push(row);
    else byRun.set(id, [row]);
  }
  return runs.flatMap(run => {
    const rows = byRun.get(key(run));
    const first = rows?.[0];
    if (!rows || !first) return [];
    const paper = byPaper.get(key(run));
    const tasks = new Map(paper?.items.map(item => [item.taskId, { ...item, state: item.state as SavedItem | null }]));
    const scales = new Set<number>();
    let sum = 0, scoredCount = 0;
    const recorded = new Set(rows.map(row => row.taskId + ':' + row.questionIndex));
    const entries = rows.map(row => {
      const item = tasks.get(row.taskId);
      const state = item?.state;
      const skipped = Array.isArray(state?.skipped) && state.skipped.includes(row.questionIndex);
      const score = skipped || row.status !== 'SCORED' ? null : validScore(gradeBookScore(row.score,row.reviews));
      if (score) {
        scales.add(score.scale);
        scoredCount++;
        sum += score.value;
      }
      return {
        order: item?.order ?? Number.MAX_SAFE_INTEGER,
        id: row.id, task: { title: state?.task?.title ?? row.task.title }, questionIndex: row.questionIndex,
        startedAt: row.startedAt as Date | null, status: skipped ? 'SKIPPED' : row.status, skipped, score: score?.display ?? (!skipped && speakWiseFromDetails(row.score?.details) ? { overall:null, details:{speakWise:speakWiseFromDetails(row.score?.details)} } : null),
      };
    });
    for (const item of tasks.values()) {
      const state = item.state;
      if (!Array.isArray(state?.units) || !Array.isArray(state.skipped)) continue;
      for (const unit of state.units) {
        const id = item.taskId + ':' + unit?.index;
        if (!Number.isInteger(unit?.index) || !state.skipped.includes(unit.index) || recorded.has(id)) continue;
        recorded.add(id);
        entries.push({
          order: item.order, id: 'skipped:' + id, task: { title: state.task?.title ?? item.task.title },
          questionIndex: unit.index, startedAt: null, status: 'SKIPPED', skipped: true, score: null,
        });
      }
    }
    const questions = entries.sort((a, b) => a.order - b.order ||
      (a.order === Number.MAX_SAFE_INTEGER ? 0 : a.questionIndex - b.questionIndex))
      .map(({ order: _order, ...question }) => question);
    const scale = scales.size === 1 ? [...scales][0]! : null;
    const answered = questions.filter(q => !q.skipped);
    const status = !answered.length ? (paper?.submittedAt ? 'SUBMITTED' : 'IN_PROGRESS')
      : answered.every(q => q.status === 'SCORED' && q.score) ? 'SCORED'
      : ['SCORING', 'IN_PROGRESS', 'SUBMITTED', 'FAILED'].find(value => answered.some(q => !q.score && q.status === value)) ?? 'FAILED';
    const { name, email, archivedEmail, deletedAt } = first.user;
    return [{
      id: run.sessionId ?? run.id, mode: run.mode, assessment: first.task.exam.name,
      startedAt: paper?.startedAt ?? first.startedAt, submittedAt: paper?.submittedAt ?? null, status,
      user: { name, email: archivedEmail ?? email, deletedAt },
      average: scale ? Number((sum / scoredCount).toFixed(1)) : null, scale,
      questionCount: questions.length, scoredCount, questions,
    }];
  });
}

export async function classResultRuns(db: PrismaService, filter: RunFilter, page: number) {
  const runs = await indexRuns(db, filter.where);
  const items = await loadRuns(db, filter, runs.slice(page * pageSize, (page + 1) * pageSize));
  return { items, total: runs.length };
}

export async function exportResultRuns(db: PrismaService, filter: RunFilter, locale: Locale) {
  const runs = await indexRuns(db, filter.where);
  const csv = [['Name', 'Email', 'Assessment', 'Mode', 'Run ID', 'Started (Asia/Taipei)', 'Submitted (Asia/Taipei)', 'Status', 'Questions', 'Scored', 'Average', 'Scale', 'Account deleted']];
  const date = (value: Date) => value.toLocaleString('sv-SE', { timeZone: 'Asia/Taipei', hour12: false }).replace(' ', 'T') + '+08:00';
  for (let offset = 0; offset < runs.length; offset += pageSize) {
    const items = await loadRuns(db, filter, runs.slice(offset, offset + pageSize));
    for (const row of items) {
      csv.push([row.user.name, row.user.email, speakingExamName(row.assessment, locale), row.mode, row.id, date(row.startedAt),
        row.submittedAt ? date(row.submittedAt) : '', row.status, String(row.questionCount), String(row.scoredCount),
        row.average?.toFixed(1) ?? '', row.scale ? String(row.scale) : row.scoredCount ? 'mixed' : '', row.user.deletedAt ? 'yes' : 'no']);
    }
  }
  const cell = (value: string) => '"' + value.replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""') + '"';
  return '\uFEFF' + csv.map(row => row.map(cell).join(',')).join('\r\n');
}
