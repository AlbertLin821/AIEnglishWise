import { describe, expect, it, vi } from 'vitest';
import { SPEAKING_DA_LABELS } from '@speakingwise/shared';
import { OutcomesService } from './outcomes.module.js';

describe('speaking class practice report', () => {
  it('separates DA from grade-book scores and counts support without inventing legacy ratings', async () => {
    const tasks = ['one', 'two'].map(id => ({ id, title: id, prompt: id }));
    const members = ['new', 'old'].map(id => ({ user: { id, name: id } }));
    const attempts = tasks.flatMap(task => members.map(({ user }) => ({
      userId: user.id, taskId: task.id, classId: 'c', startedAt: new Date(), recordings: [],
      score: { details: { speakWise: {
        scores: { A: 4, B: 4, C: 5, D: 5 },
        dynamicAssessment: user.id === 'new' ? {
          dimensions: Object.keys(SPEAKING_DA_LABELS).map(key => ({
            key, score: task.id === 'one' ? 3 : 4, needs_support: task.id === 'one',
          })),
        } : undefined,
      } } },
    })));
    const service = new OutcomesService({
      speakingClass: { findFirst: vi.fn().mockResolvedValue({ id: 'c', name: 'Class', members }) },
      examPublication: { findFirst: vi.fn().mockResolvedValue({ exam: { tasks } }) },
      attempt: { findMany: vi.fn().mockResolvedValue(attempts) },
    } as never);
    const report = await service.classReport({ id: 't', role: 'TEACHER' } as never, 'c', 'e');
    expect(report.dynamicAssessment).toHaveLength(5);
    expect(report.dynamicAssessment[2]).toMatchObject({ key: 'fluency', n: 2, mean: 3.5, needsSupport: 1 });
    expect(report.activities[1]).toMatchObject({ mean: 4.5, scaffolds: 2.5 });
  });
});
