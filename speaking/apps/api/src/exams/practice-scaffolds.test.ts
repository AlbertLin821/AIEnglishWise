import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { taskUnits } from '@speakingwise/shared';
import { PracticeScaffoldsService } from './practice-scaffolds.module.js';
import { speakingPreview } from './speaking-preview.js';

function setup(taskType = 'EXPRESS_OPINION') {
  const task = {
    id: 'task',
    title: 'Describe',
    prompt: 'Explain your choice',
    content: {},
    timing: {},
    teacherReference: null,
    taskType,
  };
  const { prompt, content, teacherReference } = task;
  const unit = taskUnits(task)[0];
  const questionVersion = createHash('sha256')
    .update(JSON.stringify({ taskType, prompt, content, teacherReference, unit }))
    .digest('hex');
  const db = {
    examSession: { findFirst: vi.fn().mockResolvedValue(null) },
    task: { findFirst: vi.fn().mockResolvedValue(task) },
    speakingBaseline: { findUnique: vi.fn().mockResolvedValue(null) },
    attempt: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  return { db, questionVersion, service: new PracticeScaffoldsService(db as never) };
}
describe('SpeakWise practice', () => {
  it('plans only for free tasks with a weak area and gives a single bilingual cue', () => {
    const scores = { A: 2, B: 3, C: 4, D: 4 };
    for (const kind of [1, 6]) expect(speakingPreview(kind, scores)).toBeNull();
    for (const kind of [2, 3, 4, 5, 7, 8]) {
      expect(speakingPreview(kind, { ...scores, A: 4, B: 4 })).toBeNull();
      expect(speakingPreview(kind, { ...scores, A: 3 })).toMatchObject({
        focus: 'A',
        level: 1,
        student: { cue_en: '' },
      });
      expect(speakingPreview(kind, scores)?.student.cue_en).toBeTruthy();
      expect(speakingPreview(kind, { ...scores, A: 1 })?.student.cue_en).toContain('___');
      for (const axis of ['B', 'C', 'D'])
        expect(speakingPreview(kind, { ...scores, [axis]: 1 })).toMatchObject({ focus: axis, level: 3 });
    }
  });
  it('refuses previews during pretest, repeat, and active exams', async () => {
    const actor = { role: 'STUDENT', id: 'u' };
    const { service, db } = setup();
    await expect(service.state(actor, 'task', 0, true)).rejects.toThrow('cannot be previewed');
    db.examSession.findFirst.mockResolvedValue({ id: 'exam' });
    await expect(service.state(actor, 'task', 0, true)).rejects.toThrow('Practice is unavailable');
    const repeat = setup('READ_ALOUD');
    repeat.db.speakingBaseline.findUnique.mockResolvedValue({ scores: { A: 1, B: 1, C: 1, D: 1 } });
    await expect(repeat.service.state(actor, 'task', 0, true)).rejects.toThrow('cannot be previewed');
  });
  it('reserves the baseline for a free response, not reading', async () => {
    const { service } = setup();
    expect(await service.state({ id: 'u' }, 'task')).toMatchObject({ preTest: true, scaffolds: [], result: null });
    expect((await setup('READ_ALOUD').service.state({ id: 'u' }, 'task')).preTest).toBe(false);
  });
  it('rejects parallel practice for the same question during an active assessment', async () => {
    const { service, db } = setup();
    db.examSession.findFirst.mockResolvedValue({ id: 'exam' });
    await expect(service.state({ id: 'u', role: 'STUDENT' }, 'task')).rejects.toThrow('Practice is unavailable');
    expect(db.attempt.findFirst).not.toHaveBeenCalled();
  });
  it('carries only the student’s prior practice feedback into the next question', async () => {
    const { service, db } = setup();
    db.speakingBaseline.findUnique.mockResolvedValue({ scores: { A: 4, B: 4, C: 4, D: 4 } });
    const dynamicAssessment = { overall_summary: '先練習語意銜接。', dimensions: [{ key: 'fluency', score: 3 }] };
    db.attempt.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      reviews: [],
      score: { details: { privateTurn: { seen: ['secret'] }, speakWise: {
        version: '3.0', status: 'scored', baseline: true, dynamicAssessment, total: 17,
      } } },
    });
    const result = await service.state({ role: 'STUDENT', id: 'u' }, 'task');
    expect(result.result).toEqual({ version: '3.0', status: 'ready', kind: 5, dynamicAssessment: {
      overall_summary: '先練習語意銜接。這一題先說明立場和理由，再給一個例子。',
      dimensions: [{ key: 'fluency', score: 3, self_check: '回聽這一題時，每個重點都能連貫地說完嗎？' }],
    } });
    expect(result.canPreview).toBe(false);
    expect(db.attempt.findFirst.mock.calls[1]?.[0].where).toMatchObject({
      userId: 'u', mode: 'PRACTICE', status: 'SCORED', OR: [
        { taskId: 'task', questionIndex: { lt: 0 } }, { task: {} }, { task: { id: { lt: 'task' } } },
      ],
    });
  });
  it('uses the same question version and never returns server state or unreleased self-checks', async () => {
    const { service, db, questionVersion } = setup();
    db.speakingBaseline.findUnique.mockResolvedValue({ attemptId: 'base' });
    const sw = {
      status: 'ready',
      version: '3.0',
      kind: 5,
      student: { hint_zh: '請補充理由' },
      scores: { A: 2, B: 4, C: 4, D: 5 },
    };
    const attempt = {
      id: 'a',
      assessmentSnapshot: { questionVersion },
      score: { details: { speakWise: sw, privateTurn: { afterRetry: 'secret' } } },
      reviews: [],
    };
    db.attempt.findFirst.mockResolvedValue(attempt);
    const result = await service.state({ id: 'u' }, 'task');
    expect(result).toMatchObject({ preTest: false, result: { student: sw.student } });
    expect(result.result).not.toHaveProperty('scores');
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(db.attempt.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ taskId: 'task', questionIndex: 0, userId: 'u', mode: 'PRACTICE' }),
      }),
    );
    db.attempt.findFirst.mockResolvedValue({ ...attempt, assessmentSnapshot: { questionVersion: 'old' } });
    expect((await service.state({ id: 'u' }, 'task')).result).toBeNull();
  });
});
