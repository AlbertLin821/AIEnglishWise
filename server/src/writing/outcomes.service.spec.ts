import { OutcomesService } from './outcomes.service';

const rows = (task: number, complexity: number, accuracy: number, pragmatics: number) =>
  [{ key: 'task', score: task }, { key: 'complexity', score: complexity }, { key: 'accuracy', score: accuracy }, { key: 'pragmatics', score: pragmatics }];
const at = (d: string) => new Date(d + 'T08:00:00Z');

function service() {
  const classes = [{
    id: 7, name: '高二 7 班', createdAt: at('2026-12-01'),
    creator: { id: 2, name: '老師' },
    teachers: [{ role: 'owner', teacher: { id: 2, name: '王老師', role: 'teacher' } }],
    students: [1, 2, 3].map((id) => ({ student: { id, name: 'S' + id, studentId: 'S' + id, schoolName: '示範高中' } })),
    examClasses: [{ exam: { id: 9, title: '練習卷', startTime: new Date(0), endTime: new Date(0), questions: [{ id: 11, type: 'paragraph_writing' }, { id: 12, type: 'paragraph_writing' }, { id: 13, type: 'paragraph_writing' }] } }],
  }];
  const grade = (questionId: number, r: unknown[], level: string, scaffoldCount: number, day: string) => ({ questionId, rows: r, level, scaffoldCount, createdAt: at(day), answer: 'x', corrections: [] });
  const sessions = [
    { id: 1, studentId: 1, examId: 9, classId: 7, status: 'submitted', answers: [{ timeSpentSeconds: 600 }], activityGrades: [grade(13, rows(4, 4, 4, 4), 'B2', 1, '2026-12-03'), grade(11, rows(2, 2, 2, 2), 'A2', 0, '2026-12-01'), grade(12, rows(3, 3, 3, 3), 'B1', 4, '2026-12-02')] },
    { id: 2, studentId: 2, examId: 9, classId: 7, status: 'in_progress', answers: [], activityGrades: [grade(11, rows(3, 2, 'NA' as never, 3), 'B1', 0, '2026-12-02')] },
  ];
  const prisma = {
    class: { findMany: jest.fn().mockResolvedValue(classes), findUnique: jest.fn().mockResolvedValue({ id: 7 }) },
    examSession: { findMany: jest.fn().mockResolvedValue(sessions) },
    examClass: { findUnique: jest.fn().mockResolvedValue({
      exam: { ...classes[0].examClasses[0].exam, kind: 'practice' }, class: { id: 7, name: '高二 7 班' },
    }) },
    studentClass: { findMany: jest.fn().mockResolvedValue(classes[0].students) },
  };
  return { svc: new OutcomesService(prisma as never), prisma, sessions };
}

describe('OutcomesService.dashboard', () => {
  it('reads the first activity as the pre-test and the last as the post-test, in question order', async () => {
    const { svc } = service();
    const data = await svc.dashboard({ id: 2, role: 'teacher' });
    const practice = (data.schools[0]!.teachers[0]!.classes[0] as { practices: { results: Record<string, unknown>[]; startDate: string | null; endDate: string | null }[] }).practices[0]!;
    const [done, started, none] = practice.results;
    expect(done).toMatchObject({ status: 'completed', activitiesDone: 3, pre: { task: 2, cefr: 'A2' }, post: { task: 4, cefr: 'B2' }, scaffoldsPerActivity: [4, 1], minutesSpent: 10 });
    expect(started).toMatchObject({ status: 'in_progress', activitiesDone: 1, post: null, pre: { accuracy: null } });
    expect(none).toMatchObject({ status: 'not_started', activitiesDone: 0 });
    expect(none).not.toHaveProperty('pre');
    // A practice set without an opening window shows when students actually worked on it.
    expect([practice.startDate, practice.endDate]).toEqual(['2026-12-01', '2026-12-03']);
    expect(data.schools[0]!.name).toBe('示範高中');
  });

  it('keeps Below A1 separate from A1 in the class report', async () => {
    const { svc, sessions } = service();
    sessions[0].activityGrades[1].level = 'Below A1';
    const report = await svc.classReport({ id: 1, role: 'admin' }, 9, 7);
    expect(report.cefr).toMatchObject({ 'Below A1': 1, A1: 0 });
  });

  it('limits a teacher to the classes they belong to', async () => {
    const { svc, prisma } = service();
    await svc.dashboard({ id: 2, role: 'teacher' });
    expect(prisma.class.findMany.mock.calls[0][0].where).toMatchObject({ teachers: { some: { teacherId: 2 } } });
    await svc.dashboard({ id: 1, role: 'admin' });
    expect(prisma.class.findMany.mock.calls[1][0].where).not.toHaveProperty('teachers');
  });

  it('reports five dimensions and a common denominator without fabricating historical organization marks', async () => {
    const { svc, sessions } = service();
    const teacher = { id: 2, role: 'teacher' as const };
    expect((await svc.dashboard(teacher)).meta.scoreScale).toEqual({ min: 0, max: 5 });
    const dynamic = [
      ...rows(4, 3, 4, 2).map((r) => ({ ...r, max_score: 4 })),
      { key: 'organization', score: 3, max_score: 4 },
    ];
    sessions[0].activityGrades[0].rows = dynamic;
    const mixed = await svc.dashboard(teacher);
    expect(mixed.meta.scoreScale).toEqual({ min: 0, max: 4, convertedLegacy: true });
    expect(mixed.meta.criteria.map((c) => c.key)).toEqual(['task', 'organization', 'complexity', 'accuracy', 'pragmatics']);
    expect(mixed.schools[0].teachers[0].classes[0]).toMatchObject({
      practices: [{ results: [
        expect.objectContaining({ pre: expect.objectContaining({ task: 1.6, organization: null }), post: expect.objectContaining({ task: 4, organization: 3 }) }),
        expect.anything(), expect.anything(),
      ] }],
    });
    expect(sessions[0].activityGrades[1].rows[0]).toEqual({ key: 'task', score: 2 });
    for (const session of sessions) for (const grade of session.activityGrades) grade.rows = dynamic;
    expect((await svc.dashboard(teacher)).meta.scoreScale).toEqual({ min: 1, max: 4 });
  });
});

describe('OutcomesService.classReport', () => {
  const actor = { id: 1, role: 'admin' };
  const newRows = (score: number, organization: number) => [
    ...rows(score, score, score, score).map((r) => ({ ...r, max_score: 4 })),
    { key: 'organization', score: organization, max_score: 4 },
  ];

  it('compares only paired marks, including for overall growth across rubric versions', async () => {
    const { svc, sessions } = service();
    const first = sessions[0].activityGrades;
    first[0].rows = newRows(3, 1);
    sessions[1].activityGrades = [
      { ...first[1], rows: newRows(1, 2) },
      { ...first[2], rows: newRows(2, 2) },
      { ...first[0], rows: newRows(4, 4) },
    ];
    const report = await svc.classReport(actor, 9, 7);
    expect(report.growth.n).toBe(2);
    expect(report.growth.byCriterion.find((c) => c.key === 'organization')).toMatchObject({ pre: 2, post: 4, n: 1 });
    expect(report.growth.pre).toBeCloseTo((1.6 + 1.2) / 2);
    expect(report.growth.post).toBeCloseTo((3 + 4) / 2);
    expect(report.distribution.reduce((n, b) => n + b.count, 0)).toBe(2);
  });

  it('keeps missing grades out of distributions, pre/post comparisons and AI insights', async () => {
    const { svc, sessions } = service();
    for (const session of sessions) for (const grade of session.activityGrades) grade.rows = [{ key: 'task', score: 'NA' }];
    const report = await svc.classReport(actor, 9, 7);
    expect(report.scoreScale).toEqual({ min: 1, max: 4 });
    expect(report.students.submitted).toBe(0);
    expect(report.activities.every((a) => a.n === 0 && a.mean === null)).toBe(true);
    expect(report.growth).toMatchObject({ n: 0, pre: null, post: null });
    expect(report.growth.byCriterion.every((c) => !c.n && c.pre === null && c.post === null)).toBe(true);
    expect(report.distribution.every((b) => !b.count)).toBe(true);
    expect(await svc.classInsights(actor, 9, 7)).toMatchObject({ criteria: [], commonErrors: [] });
    const dashboard = await svc.dashboard(actor);
    const cls = dashboard.schools[0].teachers[0].classes[0] as { practices: { results: { pre?: unknown; post: unknown }[] }[] };
    expect(cls.practices[0].results[0].pre).toBeUndefined();
    expect(cls.practices[0].results[0].post).toBeNull();
  });
});
