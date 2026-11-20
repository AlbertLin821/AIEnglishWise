import { describe, expect, it, vi } from 'vitest';
import { AttemptsService } from './attempts.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('attempt history', () => {
  it('calculates retake changes per subquestion and excludes synthetic scores', async () => {
    const row = (id: string, questionIndex: number, overall: number, provider = 'openai') => ({ id, taskId: 'task', questionIndex, startedAt: new Date('2026-11-17T10:00:00Z'), task: { title: 'Interview', taskType: 'TAKE_INTERVIEW' }, score: { overall, dimensions: {}, details: { provider } }, recordings: [{ durationMs: 30000 }] });
    const prisma = { attempt: { findMany: vi.fn().mockResolvedValue([row('first', 0, 60), row('second', 1, 50), row('latest', 0, 80), row('synthetic', 0, 0, 'synthetic')]) } };
    const result = await new AttemptsService(prisma as unknown as PrismaService).statistics('current-user');
    expect(prisma.attempt.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'current-user', score: { isNot: null } } }));
    expect(result).toMatchObject({ total: 3, syntheticCount: 1, average: 63, minutes: 2 });
    expect(result.review).toEqual(expect.arrayContaining([expect.objectContaining({ questionIndex: 0, count: 2, score: 80, change: 20, firstId: 'first', latestId: 'latest' }), expect.objectContaining({ questionIndex: 1, count: 1, score: 50, change: 0 })]));
  });
  it('只查詢目前使用者有錄音的作答，列表與總數使用相同條件', async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: 'own-attempt' }]);
    const count = vi.fn().mockResolvedValue(21);
    const prisma = {
      attempt: { findMany, count },
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
    };
    const service = new AttemptsService(prisma as unknown as PrismaService);
    const result = await service.list('current-user', 20, 20);
    const where = { userId: 'current-user', recordings: { some: {} } };
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where, take: 20, skip: 20 }));
    expect(count).toHaveBeenCalledWith({ where });
    expect(result).toEqual({ items: [{ id: 'own-attempt' }], total: 21, take: 20, skip: 20 });
  });

  it('其他使用者的作答明細回傳找不到', async () => {
    const prisma = {
      attempt: { findUnique: vi.fn().mockResolvedValue({ userId: 'another-user' }) },
    };
    const service = new AttemptsService(prisma as unknown as PrismaService);
    await expect(service.findOne('current-user', 'attempt-id')).rejects.toMatchObject({
      status: 404,
    });
  });
});
