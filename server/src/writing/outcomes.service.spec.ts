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
  const prisma = { class: { findMany: jest.fn().mockResolvedValue(classes) }, examSession: { findMany: jest.fn().mockResolvedValue(sessions) } };
  return { svc: new OutcomesService(prisma as never), prisma };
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

  it('limits a teacher to the classes they belong to', async () => {
    const { svc, prisma } = service();
    await svc.dashboard({ id: 2, role: 'teacher' });
    expect(prisma.class.findMany.mock.calls[0][0].where).toMatchObject({ teachers: { some: { teacherId: 2 } } });
    await svc.dashboard({ id: 1, role: 'admin' });
    expect(prisma.class.findMany.mock.calls[1][0].where).not.toHaveProperty('teachers');
  });
});
