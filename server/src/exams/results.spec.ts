import { ExamsService } from './exams.service';

describe('results query', () => {
  it('does not auto-submit practices or create practice absences when opening results', async () => {
    const db: any = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      exam: { findMany: jest.fn(async () => []) },
      examSession: { findMany: jest.fn(async () => []) },
    };
    const service = new ExamsService(db, {} as any);
    await (service as any).settleResultsForClasses([7]);
    expect(db.examSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ exam: expect.objectContaining({ kind: { not: 'practice' } }) }) }));
    expect(db.exam.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ kind: { not: 'practice' } }) }));
  });
  it('keeps activity, class, date and structured assessment fields in the same query', async () => {
    const db: any = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      class: { findUnique: jest.fn(async () => ({ id: 7 })) },
      exam: { findFirst: jest.fn(async () => ({ id: 12, examClasses: [{ classId: 7 }] })) },
      examSession: { findMany: jest.fn(async () => []) },
    };
    const service = new ExamsService(db, {} as any);
    jest.spyOn(service as any, 'settleResultsForClasses').mockResolvedValue(undefined);
    await service.getResults({ id: 1, role: 'admin' }, 7, 12, undefined, undefined, '2026-11-15');
    const query = db.examSession.findMany.mock.calls[0][0];
    expect(query.where.examId).toBe(12);
    expect(query.where.student.classes.some.classId).toBe(7);
    expect(query.where.OR[0].submittedAt.gte).toEqual(new Date('2026-11-14T16:00:00Z'));
    expect(query.include.answers.select).toMatchObject({
      aiScore: true, writingScore: true, cefrLevel: true, rubricSubscores: true,
    });
  });
});
