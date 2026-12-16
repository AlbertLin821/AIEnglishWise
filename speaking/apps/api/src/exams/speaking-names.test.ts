import { describe, expect, it, vi } from 'vitest';
import { AttemptsService } from '../attempts/attempts.service.js';
import { staffSummary } from '../staff-summary.js';
import { examInput } from '../users/teaching.module.js';
import { ExamsService } from './exams.service.js';

describe('speaking assessment labels', () => {
  it('accepts new requests without a category, and preserves valid legacy categories', () => {
    expect(examInput.parse({ name: 'Week 1' }).type).toBe('TOEIC');
    for (const type of ['TOEIC', 'TOEFL', 'IELTS']) {
      expect(examInput.parse({ name: 'Week 1', type }).type).toBe(type);
    }
    expect(examInput.safeParse({ name: 'Week 1', type: 'other' }).success).toBe(false);
  });

  it('displays the assessment name alongside the material, retaining task keys and hints', async () => {
    const findMany = vi.fn().mockResolvedValue([{
      id: 'a', taskType: 'TAKE_INTERVIEW', title: '新托福口說 訪談回答', exam: { name: 'Week 1' },
      hints: [{ level: 1, text: 'Try again', locale: 'EN' }, { level: 4, text: 'Give an example', locale: 'EN' }],
    }]);
    const service = new ExamsService({ task: { findMany } } as never);
    expect(await service.materials('en')).toEqual([]);
    expect(await service.materials('en',{id:'s',role:'STUDENT'})).toEqual([]);
    expect(await service.materials('en',{id:'t',role:'TEACHER'})).toEqual([{
      id: 'a', taskType: 'TAKE_INTERVIEW', title: 'Contextual Interviews', exam: 'Week 1',
      hints: [{ level: 1, text: 'Try again', locale: 'en' }, { level: 4, text: 'Give an example', locale: 'en' }],
    }]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ exam: { select: { name: true } } }),
    }));
  });

  it('localizes legacy portfolio headings and leaves student answers intact', async () => {
    const service = new AttemptsService({
      user: { findUnique: async () => ({ name: 'Student' }) },
      examSession: { findMany: async () => [] },
      speakingClass: { findMany: async () => [] },
      attempt: { findMany: async () => [{
        id: 'response', startedAt: new Date(), mode: 'PRACTICE', questionIndex: 0,
        task: { examId: 'exam', exam: { name: 'IELTS Speaking' }, title: '雅思口說 日常訪談', taskType: 'IELTS_PART_1' },
        recordings: [{ transcript: { text: 'I learned about IELTS last year.' } }],
      }] },
    } as never);
    const portfolio = await service.portfolio({ role: 'STUDENT', id: 'a', locale: 'EN' }, {});
    expect(portfolio.items[0]).toMatchObject({
      assessmentId: 'exam', assessmentTitle: 'Speaking and discussion', title: 'Short responses',
      sections: [{ response: 'I learned about IELTS last year.' }],
    });
  });

  it('counts actual tasks from visible banks, including historical task types', async () => {
    const groupBy = vi.fn().mockResolvedValue([
      { taskType: 'READ_ALOUD', _count: { _all: 4 } },
      { taskType: 'IELTS_PART_2', _count: { _all: 1 } },
    ]);
    const empty = { count: async () => 0, findMany: async () => [] };
    const summary = await staffSummary({
      speakingClass: empty, classMember: empty, adaptivePlan: empty, recording: empty,
      recordingRun: empty, examSession: empty, examPublication: empty, task: { groupBy },
      $queryRaw: async () => [{}],
    } as never, { role: 'TEACHER', id: 'teacher' }, ['class']);
    expect(groupBy).toHaveBeenCalledWith({
      by: ['taskType'], _count: { _all: true },
      where: { exam: {
        archivedAt: null, copyState: 'complete', OR: [{ classId: { in: ['class'] } }, { createdBy: 'teacher' }],
      } },
    });
    expect(summary.inventory).toEqual({ READ_ALOUD: 4, IELTS_PART_2: 1 });
  });
});
