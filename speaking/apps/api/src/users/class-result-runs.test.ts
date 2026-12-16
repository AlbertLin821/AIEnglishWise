import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@speakingwise/shared';
import { classResultsQuery } from './class-results-query.js';
import { TeachingService } from './teaching.module.js';

const actor = { id: 'teacher', role: 'ADMIN' } as AuthUser;
const attempt = (id: string, sessionId: string | null, score: number | null = 80) => ({
  id, sessionId, userId: 'student', mode: 'EXAM', startedAt: new Date('2026-12-14T15:55:00Z'),
  taskId: 'first', questionIndex: 0, task: { title: 'Read', examId: 'exam', exam: { name: 'Demo' } },
  user: { name: '=Student', email: 'deleted', archivedEmail: 'student@example.invalid', deletedAt: null },
  score: score === null ? null : { overall: score, details: {} },
  status: score === null ? 'SCORING' : 'SCORED',
});
const cafp = (value: number) => ({
  overall: value * 20,
  details: { cafp: { rubricVersion: 'cafp-v1', overall: value, scale: 5, dimensions: [], revisions: [], raw: 'internal' } },
});
const query = { page: 0, history: 'all', view: 'runs' } as const;
function setup(index: ReturnType<typeof attempt>[], answers = index) {
  const findMany = vi.fn().mockImplementation(({ select }: { select: { score?: object } }) => select.score ? answers : index);
  const examSession = { findMany: vi.fn().mockResolvedValue([{
    id: 'run', userId: 'student', examId: 'exam', submittedAt: new Date('2026-12-14T16:10:00Z'),
    items: [{ taskId: 'first', order: 1, state: { skipped: [3] } }, { taskId: 'second', order: 0, state: {} }],
  }]) };
  const db = {
    speakingClass: { findFirst: vi.fn().mockResolvedValue({ members: [{ userId: 'student' }] }) },
    examSession, attempt: { findMany, count: vi.fn().mockResolvedValue(index.length) },
    $transaction: (operations: Promise<unknown>[]) => Promise.all(operations),
  };
  return { service: new TeachingService(db as never), findMany, db };
}

describe('class result runs', () => {
  it('uses neutral assessment and task titles in CSV without renaming the original records', async () => {
    const row = attempt('a', 'run');
    row.task.title = '多益口說 朗讀';
    row.task.exam.name = 'TOEIC Speaking';
    const { service } = setup([row]);
    const user = { ...actor, locale: 'EN' };
    const answers = await service.export(user, 'class', { page: 0, history: 'all' });
    const runs = await service.export(user, 'class', query);
    for (const csv of [answers, runs]) {
      expect(csv).not.toMatch(/TOEIC|多益/);
      expect(csv).toContain('"Reading, description and questions"');
    }
    expect(answers).toContain('"Read a Text Aloud"');
    expect(row.task).toMatchObject({ title: '多益口說 朗讀', exam: { name: 'TOEIC Speaking' } });
  });

  it('keeps the original response and CSV by default and rejects unknown views', async () => {
    expect(classResultsQuery.parse({ view: 'runs' })).toEqual({ view: 'runs', page: 0 });
    expect(classResultsQuery.safeParse({ view: 'x' }).success).toBe(false);
    const { service, findMany } = setup([attempt('a', 'run'), attempt('b', 'run')]);
    const old = { page: 1, history: 'all' } as const;
    expect((await service.results(actor, 'class', old)).total).toBe(2);
    expect(findMany.mock.calls[0]![0]).toMatchObject({ skip: 50, take: 50 });
    const csv = await service.export(actor, 'class', old);
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv).toContain('"Task","Question"');
  });

  it('keeps access and date filters when selecting runs, then includes the rest of the same run across midnight', async () => {
    const start = attempt('a', 'run');
    const end = { ...attempt('b', 'run', 100), startedAt: new Date('2026-12-14T16:05:00Z'), taskId: 'second' };
    const { service, findMany } = setup([start], [start, end, attempt('other', 'other')]);
    const params = { ...query, to: '2026-12-14', runId: 'run' };
    const results = await service.results(actor, 'class', params);
    expect(results).toMatchObject({ total: 1, items: [{
      id: 'run', average: 90, scale: 100, scoredCount: 2, questionCount: 2, status: 'SCORED',
      submittedAt: new Date('2026-12-14T16:10:00Z'), user: { email: 'student@example.invalid' },
      questions: [{ id: 'b' }, { id: 'a' }],
    }] });
    const scope = findMany.mock.calls[0]![0].where.AND[0];
    expect(scope).toMatchObject({ recordings: { some: {} }, OR: [{ classId: 'class' }, { classId: null, userId: { in: ['student'] } }] });
    expect(findMany.mock.calls[0]![0].where.AND[1]).toMatchObject({ startedAt: { lt: new Date('2026-12-14T16:00:00Z') }, OR: [{ sessionId: 'run' }, { id: 'run', sessionId: null }] });
    expect(findMany.mock.calls[1]![0].where.AND[0]).toEqual(scope);
    const csv = await service.export(actor, 'class', params);
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain("'=Student");
    expect(csv).toContain('"2026-12-15T00:10:00+08:00","SCORED","2","2","90.0","100"');
  });

  it('keeps retakes, students, assessments, practice and legacy answers separate', async () => {
    const exam = attempt('a', 'run');
    const practice = { ...attempt('p1', null), mode: 'PRACTICE', practiceActivityId: 'shared' };
    const { service } = setup([exam, attempt('b', 'retake'), { ...exam, id: 'c', userId: 'other' },
      { ...exam, id: 'd', task: { ...exam.task, examId: 'other' } },
      practice, { ...practice, id: 'p2' }, attempt('legacy1', null), attempt('legacy2', null)]);
    const result = await service.results(actor, 'class', query);
    expect(result.total).toBe(8);
    expect(result.items.every(row => 'questionCount' in row && row.questionCount === 1)).toBe(true);
  });

  it('uses scored answers on one scale only, ignoring skipped, synthetic and pending scores', async () => {
    const rows = [
      { ...attempt('a', 'run'), score: cafp(3) },
      { ...attempt('b', 'run'), questionIndex: 1, score: cafp(4) },
      { ...attempt('c', 'run', null), questionIndex: 2 },
      { ...attempt('d', 'run'), questionIndex: 3, score: cafp(5) },
      { ...attempt('e', 'run'), questionIndex: 4, score: { overall: 0, details: { provider: 'synthetic' } } },
    ];
    const { service } = setup(rows);
    const result = await service.results(actor, 'class', query);
    expect(result.items[0]).toMatchObject({ status: 'SCORING', average: 3.5, scale: 5, questionCount: 5, scoredCount: 2 });
    expect(JSON.stringify(result)).not.toContain('internal');
    const mixed = setup([...rows, { ...attempt('f', 'run'), questionIndex: 5 }]);
    expect((await mixed.service.results(actor, 'class', query)).items[0]).toMatchObject({ average: null, scale: null, scoredCount: 3 });
    const pending = setup([attempt('g', 'run', null)]);
    expect((await pending.service.results(actor, 'class', query)).items[0]).toMatchObject({ average: null, scale: null, scoredCount: 0 });
  });

  it('paginates groups, exports all groups and preserves a real zero', async () => {
    const rows = Array.from({ length: 51 }, (_, i) => attempt(String(i), 'session' + i, 0));
    const { service } = setup([...rows, { ...attempt('extra', 'session50', 0), questionIndex: 1 }]);
    const params = { ...query, page: 1 };
    const result = await service.results(actor, 'class', params);
    expect(result).toMatchObject({ total: 51, items: [{ id: 'session50', average: 0, scoredCount: 2 }] });
    expect((await service.export(actor, 'class', params)).split('\r\n')).toHaveLength(52);
  });

  it('includes skipped units without attempts only for the selected class and never invents unattempted units', async () => {
    const { service, db } = setup([attempt('a', 'run'), { ...attempt('b', 'run', 100), questionIndex: 2 }]);
    db.examSession.findMany.mockImplementation(({ where }) => where.classId === 'class' ? [{
      id: 'run', userId: 'student', examId: 'exam', submittedAt: new Date('2026-12-14T16:10:00Z'),
      items: [{ taskId: 'first', order: 1, state: {
        task: { title: 'Exam snapshot' }, units: [{ index: 0 }, { index: 1 }, { index: 2 }, { index: 3 }], skipped: [1, 9],
      } }],
    }] : []);
    const result = await service.results(actor, 'class', query);
    expect(result.items[0]).toMatchObject({
      status: 'SCORED', average: 90, questionCount: 3, scoredCount: 2,
      questions: [{ id: 'a' }, {
        id: 'skipped:first:1', skipped: true, score: null, task: { title: 'Exam snapshot' }, startedAt: null,
      }, { id: 'b' }],
    });
    expect(await service.export(actor, 'class', query)).toContain('"SCORED","3","2","90.0","100"');
    expect((await service.results(actor, 'other', query)).items[0]).toMatchObject({ questionCount: 2, submittedAt: null });
    const empty = setup([]);
    expect(await empty.service.results(actor, 'class', query)).toEqual({ total: 0, items: [] });
    expect(empty.db.examSession.findMany).not.toHaveBeenCalled();
  });

  it('keeps latest-only selection and checks permissions before loading scores', async () => {
    const { service, findMany, db } = setup([attempt('a', 'latest'), attempt('b', 'older')]);
    await service.results(actor, 'class', { page: 0, view: 'runs' });
    expect(findMany.mock.calls[1]![0].where.AND[1].OR[0]).toEqual({ sessionId: { in: ['latest'] } });
    db.speakingClass.findFirst.mockResolvedValue(null);
    findMany.mockClear();
    await expect(service.results(actor, 'class', query)).rejects.toThrow('Class not found');
    await expect(service.export(actor, 'class', query)).rejects.toThrow('Class not found');
    expect(findMany).not.toHaveBeenCalled();
  });
});
