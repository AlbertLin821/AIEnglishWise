import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ExamsService } from './exams.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';

describe('ExamsService submit flows', () => {
  let service: ExamsService;
  const mockScoreSubmittedSession = jest.fn().mockResolvedValue({ objective: [], writing: { queued: 0 } });
  const mockPrisma = {
    examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma)),
    $queryRaw: jest.fn().mockResolvedValue([{ c: 1 }]),
    examSession: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    answer: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    question: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockScoreSubmittedSession.mockReset();
    mockScoreSubmittedSession.mockResolvedValue({ objective: [], writing: { queued: 0 } });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExamsService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: ScoringService,
          useValue: { scoreSubmittedSession: mockScoreSubmittedSession },
        },
      ],
    }).compile();

    service = module.get(ExamsService);
  });

  it.each([
    { status: 'submitted', submittedAt: null },
    { status: 'graded', submittedAt: new Date() },
    { status: 'in_progress', submittedAt: new Date() },
  ])('submitExam returns the saved session on retry for $status with submittedAt=$submittedAt', async (state) => {
    const saved = { id: 1, studentId: 101, ...state };
    mockPrisma.examSession.findUnique.mockResolvedValue({ ...saved, exam: { timeLimit: 60 } });
    mockPrisma.examSession.findUniqueOrThrow.mockResolvedValue(saved);

    await expect(service.submitExam(1, 101)).resolves.toEqual(saved);
    await expect(service.submitExam(1, 101, [{ questionId: 7, content: 'replacement' }])).resolves.toEqual(saved);
    expect(mockPrisma.examSession.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: 1 } });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.examSession.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.answer.upsert).not.toHaveBeenCalled();
    expect(mockScoreSubmittedSession).not.toHaveBeenCalled();
  });

  it('submitExam rejects a concurrent submission that lost the in-progress claim', async () => {
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 11,
      studentId: 101,
      status: 'in_progress',
      exam: { timeLimit: 60 },
    });
    mockPrisma.examSession.updateMany.mockResolvedValueOnce({ count: 0 });

    const submission = service.submitExam(11, 101);
    await expect(submission).rejects.toBeInstanceOf(BadRequestException);
    await expect(submission).rejects.toMatchObject({ message: '已交卷' });
    expect(mockPrisma.examSession.updateMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.examSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 11, status: 'in_progress' } }),
    );
    expect(mockPrisma.answer.upsert).not.toHaveBeenCalled();
    expect(mockScoreSubmittedSession).not.toHaveBeenCalled();
  });

  it('submitExam rejects when session missing', async () => {
    mockPrisma.examSession.findUnique.mockResolvedValue(null);

    await expect(service.submitExam(999, 101)).rejects.toBeInstanceOf(NotFoundException);
    expect(mockScoreSubmittedSession).not.toHaveBeenCalled();
  });

  it('submitExam rejects sessions owned by another student', async () => {
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 12,
      studentId: 101,
      status: 'in_progress',
      exam: { timeLimit: 60 },
    });

    await expect(service.submitExam(12, 202)).rejects.toBeInstanceOf(ForbiddenException);
    expect(mockPrisma.examSession.updateMany).not.toHaveBeenCalled();
    expect(mockScoreSubmittedSession).not.toHaveBeenCalled();
  });

  it('submitExam returns before background scoring retries a failure', async () => {
    jest.useFakeTimers();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      mockPrisma.examSession.findUnique.mockResolvedValue({
        id: 2,
        studentId: 101,
        status: 'in_progress',
        exam: { timeLimit: 10 },
      });
      mockPrisma.examSession.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.examSession.findUniqueOrThrow.mockResolvedValue({ id: 2, status: 'submitted' });
      mockScoreSubmittedSession.mockRejectedValueOnce(new Error('scoring boom'));

      const result = await service.submitExam(2, 101);

      expect(result.status).toBe('submitted');
      expect(mockScoreSubmittedSession).toHaveBeenCalledTimes(1);
      expect(mockScoreSubmittedSession).toHaveBeenCalledWith(2);
      await jest.advanceTimersByTimeAsync(2000);
      expect(mockScoreSubmittedSession).toHaveBeenCalledTimes(2);
      expect(mockScoreSubmittedSession).toHaveBeenLastCalledWith(2);
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('submitAnswer 於時間歸零後拒絕作答', async () => {
    const started = new Date(Date.now() - 61 * 60 * 1000);
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 3,
      studentId: 101,
      status: 'in_progress',
      startedAt: started,
      exam: { timeLimit: 60 },
    });

    await expect(service.submitAnswer(3, 101, 10, 'late')).rejects.toMatchObject({
      message: '作答時間已結束',
    });
    expect(mockPrisma.answer.upsert).not.toHaveBeenCalled();
  });

  it('submitAnswer 重複寫入以 upsert 單一筆（同一題覆寫）', async () => {
    const started = new Date();
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 4,
      studentId: 101,
      status: 'in_progress',
      startedAt: started,
      exam: { timeLimit: 60 },
    });
    mockPrisma.question.findUnique.mockResolvedValue({ id: 20, examId: undefined, type: 'essay' });
    mockPrisma.answer.findUnique.mockResolvedValue(null);
    mockPrisma.answer.upsert.mockResolvedValue({ id: 1 });

    await service.submitAnswer(4, 101, 20, 'a');
    await service.submitAnswer(4, 101, 20, 'b');

    expect(mockPrisma.answer.upsert).toHaveBeenCalledTimes(2);
    expect(mockPrisma.answer.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { sessionId_questionId: { sessionId: 4, questionId: 20 } },
        update: expect.objectContaining({ content: 'b' }),
      }),
    );
  });
});
