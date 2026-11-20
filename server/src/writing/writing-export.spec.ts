import { WritingPracticeService } from './writing-practice.service';

describe('research export for assessment activities', () => {
  function setup(role = 'admin') {
    const session = {
      id: 40, status: 'graded', submittedAt: new Date('2026-11-15T02:00:00Z'), answeredQuestionCount: 1,
      student: { studentId: 'TEST', name: 'Test student' }, exam: { questions: [{ id: 30, orderNum: 1 }] },
      writingEvents: [], writingSnapshots: [], aiUsageLogs: [], cheatLogs: [],
      answers: [{ questionId: 30, content: 'Hello,\n"teacher"', wordCount: 2, aiScore: 80, aiFeedback: 'feedback', writingScore: 4, cefrLevel: 'B2',
        rubricSubscores: { taskCompletion: 4, coherenceCohesion: 3.5, lexicalResource: 4, grammaticalRangeAccuracy: 3 } }],
    };
    const db: any = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      exam: { findFirst: jest.fn(async () => ({ id: 12, examClasses: [{ classId: 7 }] })), findUnique: jest.fn(async () => ({ kind: 'assessment' })) },
      class: { findUnique: jest.fn(async () => ({ id: 7 })) },
      teacherClass: { findFirst: jest.fn(async () => ({})), findUnique: jest.fn(async () => ({})), findMany: jest.fn(async () => [{ classId: 7 }]) },
      examSession: { findMany: jest.fn(async () => [session]) },
    };
    return { db, service: new WritingPracticeService(db, {} as any), actor: { id: 1, role } };
  }
  it('exports exam answers, quoted text and persisted scores even without practice logs', async () => {
    const { service, actor, db } = setup();
    const csv = await service.exportExamWritingRawLogCsv(12, actor, 7, '2026-11-15');
    expect(csv).toContain('"answer","40","TEST"');
    expect(csv).toContain('""cefrLevel"":""B2""');
    expect(csv).toContain('""rubricSubscores""');
    expect(db.examSession.findMany.mock.calls[0][0].where.OR).toHaveLength(3);
    expect(db.examSession.findMany.mock.calls[0][0].where.student).toEqual({ classes: { some: { classId: 7 } } });
  });
  it('exports original score, CEFR and all four rubric dimensions', async () => {
    const { service, actor } = setup();
    const csv = await service.exportExamWritingMetricsCsv(12, actor);
    const header = csv.slice(0, csv.indexOf('\n'));
    expect(header).toContain('finalAiScore,finalWritingScore,finalCefrLevel,rubricTaskCompletion,rubricCoherenceCohesion,rubricLexicalResource,rubricGrammaticalRangeAccuracy');
    expect(csv).toContain('"80","4","B2","4","3.5","4","3"');
  });
  it('limits a teacher export to their classes and preserves access checks', async () => {
    const { service, actor, db } = setup('teacher');
    await service.exportExamWritingRawLogCsv(12, actor);
    expect(db.examSession.findMany.mock.calls[0][0].where.student).toEqual({ classes: { some: { classId: { in: [7] } } } });
    db.exam.findFirst.mockResolvedValueOnce(null);
    await expect(service.exportExamWritingRawLogCsv(12, actor)).rejects.toThrow();
  });
});
