import { ExamsService } from './exams.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ScoringService } from '../scoring/scoring.service';

describe('unpublish', () => {
  const actor = { id: 1, role: 'admin' };
  const now = new Date('2026-12-17T10:00:00Z');
  const exam = {
    id: 5, kind: 'assessment', status: 'published', publishedVersion: 2,
    startTime: new Date('2026-12-17T08:00:00Z'), endTime: new Date('2026-12-17T11:00:00Z'),
    timeLimit: 30, examClasses: [{ classId: 1 }], questions: [{ id: 3 }],
  };
  const tx = {
    $queryRaw: jest.fn(), $executeRaw: jest.fn(),
    exam: { findFirst: jest.fn(), update: jest.fn() },
    examSession: { findMany: jest.fn(), create: jest.fn() },
    examPublicationVersion: { findUnique: jest.fn() },
    student: { findUnique: jest.fn() },
    $transaction: (fn: (db: unknown) => Promise<unknown>) => fn(tx),
  };
  const service = new ExamsService(tx as unknown as PrismaService, {} as ScoringService);
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest.resetAllMocks();
    tx.exam.findFirst.mockResolvedValue(exam);
  });
  afterEach(() => { jest.useRealTimers(); });

  it('excludes pending, submitted and graded records and only changes the exam status', async () => {
    tx.examSession.findMany.mockResolvedValue([]);
    await service.unpublish(5, actor);
    expect(tx.examSession.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { examId: 5, status: { in: ['in_progress', 'paused'] }, submittedAt: null },
    }));
    expect(tx.exam.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { status: 'draft' } });
  });

  it('allows an expired timer and an expired saved deadline', async () => {
    tx.examSession.findMany.mockResolvedValue([
      { startedAt: new Date('2026-12-17T09:30:00Z') },
      { startedAt: now, definition: { content: { exam: { endTime: now.toISOString() } } } },
    ]);
    await service.unpublish(5, actor);
    expect(tx.exam.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    { startedAt: now },
    { startedAt: exam.startTime, definition: { content: { exam: { timeLimit: 180 } } } },
    { startedAt: exam.startTime, definition: { content: { exam: { kind: 'practice' } } } },
  ])('protects an unfinished attempt alongside expired attempts: %j', async run => {
    tx.examSession.findMany.mockResolvedValue([{ startedAt: exam.startTime }, run]);
    await expect(service.unpublish(5, actor)).rejects.toThrow('仍有學生');
    expect(tx.exam.update).not.toHaveBeenCalled();
  });

  it('rejects a start if publication changed before the shared lock', async () => {
    tx.student.findUnique.mockResolvedValue({ classes: [{ classId: 1 }] });
    tx.$queryRaw.mockResolvedValue([]);
    await expect(service.startSession(9, 5)).rejects.toThrow('考卷已停止發放');
    expect(tx.examSession.create).not.toHaveBeenCalled();
  });
});
