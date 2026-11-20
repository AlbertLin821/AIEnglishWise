import { describe, expect, it, vi } from 'vitest';
import { AttemptsService } from './attempts.service.js';

describe('rubric-separated learning statistics', () => {
  const cafp = (overall: number) => ({ provider: 'openai', cafp: { rubricVersion: 'cafp-v1', scale: 5, overall, dimensions: [], revisions: [] } });
  const row = (id: string, overall: number, details: unknown, questionVersion = 'original') => ({ id, taskId: 'task', questionIndex: 0, startedAt: new Date('2026-11-18T17:00:00Z'), assessmentSnapshot: { questionVersion }, task: { title: 'Question', taskType: 'READ_ALOUD' }, score: { overall, details, dimensions: {}, model: 'test' }, recordings: [{ durationMs: 30000 }] });
  function service() { return new AttemptsService({ attempt: { findMany: vi.fn().mockResolvedValue([row('old', 77, {}), row('a', 60, cafp(3)), row('b', 80, cafp(4)), row('new-question', 100, cafp(5), 'changed'), row('synthetic', 0, { provider: 'synthetic' })]) } } as never); }
  it('uses native CAFP scores and Taipei calendar dates without mixing legacy percentages', async () => {
    const result = await service().statistics('student');
    expect(result).toMatchObject({ scale: 5, rubric: 'cafp', total: 3, average: 4, available: { cafp: 3, legacy: 1 }, syntheticCount: 1 });
    expect(result.trend).toEqual([{ date: '2026-11-19', count: 3, average: 4 }]);
    expect(result.review).toHaveLength(2);
    expect(result.review.find(item => item.count === 2)).toMatchObject({ firstId: 'a', latestId: 'b', score: 4, change: 1 });
  });
  it('keeps the original legacy scale and never reinterprets its historical scores', async () => {
    const result = await service().statistics('student', 'legacy');
    expect(result).toMatchObject({ scale: 100, total: 1, average: 77 });
    expect(result.review[0]).toMatchObject({ firstId: 'old', latestId: 'old', score: 77, change: 0 });
  });
});
