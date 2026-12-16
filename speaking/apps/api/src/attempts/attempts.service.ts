import { assignedClass } from '../users/class-access.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { speakWiseFromDetails, taskUnits, scoreLabel, cafpFromDetails, TASK_LABELS, speakingExamName, speakingTaskTitle } from '@speakingwise/shared';
import { resolveLocale } from '../common/locale.js';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service.js';
import { studentTask } from '../exams/student-task.js';
import { publicScore, publicScoreDetails } from '../common/public-score.js';

export interface CreateAttemptInput {
  taskId: string;
  mode: 'EXAM' | 'PRACTICE';
  notes?: string;
  questionIndex?: number;
  sessionId?: string;
}

@Injectable()
export class AttemptsService {
  constructor(private readonly prisma: PrismaService) {}

  async portfolio(actor: { id: string; role: string; locale?: string }, query: { from?: string; to?: string; mode?: string; examId?: string; classId?: string; userId?: string }) {
    const userId = query.userId ?? actor.id;
    const locale = resolveLocale(actor.locale);
    if (actor.role === 'STUDENT' && userId !== actor.id) throw new ForbiddenException('Only your own portfolio is available');
    for (const value of [query.from, query.to]) if (value && (Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) throw new BadRequestException('Invalid date');
    if (query.from && query.to && query.from > query.to) throw new BadRequestException('From date must not follow to date');
    let scope: Prisma.AttemptWhereInput = query.classId ? { classId: query.classId } : {};
    let deletedClass = false;
    if (actor.role === 'TEACHER' || query.classId) {
      if (!query.classId) throw new BadRequestException('Choose a class');
      const classroom = await this.prisma.speakingClass.findFirst({ where: { id: query.classId, ...(actor.role === 'TEACHER' ? { ...assignedClass(actor.id) } : {}) }, select: { deletedAt: true } });
      if (!classroom) throw new ForbiddenException('Class access required');
      deletedClass = Boolean(classroom.deletedAt);
      const member = await this.prisma.classMember.findFirst({ where: { classId: query.classId, userId }, select: { userId: true } });
      const previous = member ? null : await this.prisma.attempt.findFirst({ where: { classId: query.classId, userId }, select: { id: true } });
      if (!member && !previous) throw new ForbiddenException('Student class access required');
      if (actor.role !== 'STUDENT') {
        const legacy = await this.prisma.classMember.findFirst({ where: { classId: query.classId, userId, ...(actor.role === 'TEACHER' ? { user: { memberships: { every: { classId: query.classId } } } } : {}) }, select: { userId: true } });
        scope = { OR: [{ classId: query.classId }, ...(legacy ? [{ classId: null }] : [])] };
      }
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, deletedAt: true } });
    if (!user) throw new NotFoundException('Student not found');
    const completedSessions = await this.prisma.examSession.findMany({ where: { userId, status: 'SUBMITTED' }, select: { id: true } });
    const rows = await this.prisma.attempt.findMany({ where: {
      userId, recordings: { some: {} }, ...(query.mode && query.mode !== 'all' ? { mode: query.mode === 'practice' ? 'PRACTICE' : 'EXAM' } : {}), ...(query.examId ? { task: { examId: query.examId } } : {}),
      startedAt: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00+08:00`) } : {}), ...(query.to ? { lt: new Date(new Date(`${query.to}T00:00:00+08:00`).getTime() + 86400000) } : {}) },
      AND: [scope, { OR: [{ mode: 'PRACTICE' }, { mode: 'EXAM', sessionId: { in: completedSessions.map(session => session.id) } }] }],
    }, take: 201, orderBy: [{ startedAt: 'asc' }, { id: 'asc' }], select: {
      id: true, classId: true, mode: true, startedAt: true, submittedAt: true, questionIndex: true, promptSnapshot: true, assessmentSnapshot: true,
      task: { select: { title: true, prompt: true, taskType: true, examId: true, exam: { select: { name: true } } } }, score: { select: { overall: true, details: true, model: true, promptVersion: true } },
      recordings: { select: { status: true, error: true, transcript: { select: { text: true, provider: true } } } },
    } });
    if (rows.length > 200) throw new BadRequestException('More than 200 responses; narrow the date or assessment range');
    const deletedClasses = new Set((await this.prisma.speakingClass.findMany({ where: { id: { in: rows.flatMap(row => row.classId ? [row.classId] : []) }, deletedAt: { not: null } }, select: { id: true } })).map(row => row.id));
    return { name: user.name, platform: 'Speaking', generatedAt: new Date().toISOString(), items: rows.map(row => {
      const safeScore = (row.score?.details as { provider?: string } | null)?.provider === 'synthetic' ? null : actor.role === 'STUDENT' ? publicScore(row.score) : row.score;
      const cafp = cafpFromDetails(safeScore?.details);
      const sw = speakWiseFromDetails(safeScore?.details);
      const feedback = cafp ? [cafp.overallEvaluation, 'Audio features were not measured; feedback uses the transcript.', ...cafp.dimensions.map(dimension => `${dimension.dimension}: ${dimension.score} / 5\n${dimension.comment}\n${dimension.evidence}`), ...cafp.revisions.map(revision => `${revision.original}\n→ ${revision.revised}\n${revision.explanation}`), `Model: ${row.score?.model}; Prompt: ${row.score?.promptVersion}`].join('\n\n') : safeScore ? JSON.stringify(publicScoreDetails(safeScore.details), null, 2) : row.recordings.map(recording => recording.error ?? recording.status).join('\n');
      return { id: row.id, assessmentId: row.task.examId, assessmentTitle: speakingExamName(row.task.exam.name, locale), title: speakingTaskTitle(row.task.title, locale), mode: row.mode, startedAt: row.startedAt.toISOString(), submittedAt: row.submittedAt?.toISOString() ?? null, deleted: Boolean(user.deletedAt || deletedClass || (row.classId && deletedClasses.has(row.classId))), sections: [{ title: `${TASK_LABELS[locale][row.task.taskType]} · Q${row.questionIndex + 1}`, prompt: row.task.taskType === 'LISTEN_AND_REPEAT' ? studentTask({ ...row.task, content: {} }).prompt : row.promptSnapshot ?? row.task.prompt, ...((row.assessmentSnapshot as { content?: { imageUrl?: string; imageAlt?: string } } | null)?.content?.imageUrl ? { image: { url: (row.assessmentSnapshot as { content: { imageUrl: string } }).content.imageUrl, alt: (row.assessmentSnapshot as { content: { imageAlt?: string } }).content.imageAlt ?? '' } } : {}), dimensions: sw?.scores ? Object.entries(sw.scores).map(([label,score])=>({label,score,max:5})) : cafp?.dimensions.map(dimension => ({ label: dimension.dimension.replace(/([A-Z])/g, ' $1'), score: dimension.score, max: 5 })) ?? [], response: row.recordings.map(recording => recording.transcript?.provider === 'synthetic' ? '' : recording.transcript?.text ?? '').join('\n'), score: safeScore ? scoreLabel(safeScore) : 'Not scored', feedback, versions: [] }] };
    }) };
  }

  async list(userId: string, take: number, skip: number) {
    const where = { userId, recordings: { some: {} } };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.attempt.findMany({
        where,
        take,
        skip,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          mode: true,
          status: true,
          startedAt: true,
          submittedAt: true,
          task: {
            select: { id: true, title: true, taskType: true, exam: { select: { type: true } } },
          },
          recordings: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true, durationMs: true, status: true, scoreRequestedAt: true },
          },
          score: { select: { overall: true, details: true, model: true, promptVersion: true } },
        },
      }),
      this.prisma.attempt.count({ where }),
    ]);
    return { items: items.map(item => ({ ...item, ...('score' in item ? { score: publicScore(item.score) } : {}) })), total, take, skip };
  }

  async create(userId: string, input: CreateAttemptInput) {
    throw new BadRequestException({ message: 'Reserve a recording run before recording', code: 'RECORDING_RUN_REQUIRED' });
  }
  async findOne(userId: string, attemptId: string) {
    const attempt = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      include: {
        task: true,
        recordings: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, status: true, durationMs: true, createdAt: true },
        },
        score: { select: { overall: true, dimensions: true, details:true } },
      },
    });

    if (!attempt || attempt.userId !== userId) {
      throw new NotFoundException({ message: 'Attempt not found' });
    }

    const { assessmentSnapshot: _snapshot, promptSnapshot, task: originalTask, ...visible } = attempt;
    const task = studentTask(originalTask);
    const safePrompt = task.taskType === 'LISTEN_AND_REPEAT' ? task.prompt : promptSnapshot;
    return { ...visible, score:publicScore(attempt.score), task, promptSnapshot: safePrompt, questionPrompt: safePrompt?.split('\nCurrent question:\n').at(-1) ?? taskUnits(task).find(unit => unit.index === attempt.questionIndex)?.prompt ?? task.prompt };
  }

  async statistics(userId: string, rubric: 'auto' | 'cafp' | 'legacy' | 'speakwise' | 'match' = 'auto') {
    const allRows = await this.prisma.attempt.findMany({ where: { userId, score: { isNot: null } }, orderBy: { startedAt: 'asc' }, select: {
      id: true, taskId: true, questionIndex: true, startedAt: true, assessmentSnapshot: true,
      task: { select: { title: true, taskType: true } },
      score: { select: { overall: true, dimensions: true, details: true, model: true } },
      recordings: { select: { durationMs: true }, take: 1, orderBy: { createdAt: 'desc' } },
    } });
    const verified = allRows.filter(row => (row.score?.details as { provider?: string } | null)?.provider !== 'synthetic');
    const valid = verified.filter(row => row.score?.overall != null && speakWiseFromDetails(row.score.details)?.status !== 'ready');
    const kind = (row: typeof valid[number]) => {
      const sw = speakWiseFromDetails(row.score?.details);
      return sw ? (sw.match_percent !== undefined ? 'match' : 'speakwise') : cafpFromDetails(row.score?.details) ? 'cafp' : 'legacy';
    };
    const available = {speakwise:0,match:0,cafp:0,legacy:0};
    for (const row of valid) available[kind(row)]++;
    const selected = rubric === 'auto' ? (available.speakwise ? 'speakwise' : available.match ? 'match' : available.cafp ? 'cafp' : 'legacy') : rubric;
    const scale = selected === 'speakwise' ? 20 : selected === 'cafp' ? 5 : 100;
    const rows = valid.filter(row => kind(row) === selected);
    const score = (row: typeof rows[number]) => {
      const sw = speakWiseFromDetails(row.score?.details);
      return sw?.total ?? sw?.match_percent ?? cafpFromDetails(row.score?.details)?.overall ?? row.score!.overall!;
    };
    const rounded = (value: number) => scale === 5 ? Number(value.toFixed(1)) : Math.round(value);
    const daily = new Map<string, { count: number; total: number }>();
    const types = new Map<string, { count: number; total: number }>();
    const grouped = new Map<string, typeof rows>();
    let durationMs = 0;
    for (const row of rows) {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(row.startedAt);
      const date = daily.get(day) ?? { count: 0, total: 0 };
      date.count++; date.total += score(row); daily.set(day, date);
      const type = types.get(row.task.taskType) ?? { count: 0, total: 0 };
      type.count++; type.total += score(row); types.set(row.task.taskType, type);
      const key = `${row.taskId}:${row.questionIndex}:${(row.assessmentSnapshot as { questionVersion?: string } | null)?.questionVersion ?? 'historical'}`;
      grouped.set(key, [...(grouped.get(key) ?? []), row]);
      durationMs += row.recordings[0]?.durationMs ?? 0;
    }
    return {
      scale, rubric: selected, available,
      total: rows.length, syntheticCount: allRows.length - verified.length, fixtureCount: rows.filter((row) => row.score?.model === 'ui-fixture').length, minutes: Math.round(durationMs / 60000),
      average: rows.length ? rounded(rows.reduce((sum, row) => sum + score(row), 0) / rows.length) : null,
      trend: [...daily].slice(-30).map(([date, value]) => ({ date, count: value.count, average: rounded(value.total / value.count) })),
      byType: [...types].map(([type, value]) => ({ type, count: value.count, average: rounded(value.total / value.count) })),
      review: [...grouped].map(([group, items]) => {
        const first = items[0]!; const latest = items[items.length - 1]!;
        return { group, taskId: latest.taskId, questionIndex: latest.questionIndex, title: latest.task.title, type: latest.task.taskType, latestId: latest.id, firstId: first.id, count: items.length, score: score(latest), change: rounded(score(latest) - score(first)) };
      }).sort((a, b) => a.score - b.score),
    };
  }

  /** 檢查這筆作答是不是這個使用者的，錄音上傳時會用到。 */
  async assertOwned(userId: string, attemptId: string): Promise<string> {
    const attempt = await this.prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { userId: true, taskId: true },
    });

    if (!attempt) {
      throw new NotFoundException({ message: 'Attempt not found' });
    }

    if (attempt.userId !== userId) {
      throw new ForbiddenException({ message: 'Not your attempt' });
    }

    return attempt.taskId;
  }
}
