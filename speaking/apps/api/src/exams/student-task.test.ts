import { describe, expect, it, vi } from 'vitest';
import { studentTask, studentUnit } from './student-task.js';
import { SessionsService } from './sessions.service.js';
import { AttemptsService } from '../attempts/attempts.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const task = { id: 'task', title: 'Repeat', taskType: 'LISTEN_AND_REPEAT', prompt: 'SECRET TARGET', content: { text: 'SECRET TARGET', sentences: [{ index: 1, text: 'SECRET TARGET' }, { index: 3, text: 'ANOTHER SECRET' }], map: { landmarks: ['SECRET TARGET'] }, audio: [{ index: 0, url: '/speaking/assets/audio/a.wav', segments: [{ text: 'SECRET TARGET', url: '/part.wav' }] }] }, teacherReference: { groundTruth: 'PRIVATE GROUND TRUTH' }, timing: { answerSec: 12 } };
describe('student task projection', () => {
  it('removes grading references, repeat text, chunk transcripts and marks missing audio pending without changing the source', () => {
    const result = studentTask(task);
    expect(JSON.stringify(result)).not.toMatch(/SECRET|GROUND TRUTH|teacherReference|segments/);
    expect(result.content).toMatchObject({ sentences: [{ index: 1, pending: false }, { index: 3, pending: true }] });
    expect(task.prompt).toBe('SECRET TARGET');
    expect(studentUnit(task.taskType, { prompt: task.prompt, listenSec: 7 })).toMatchObject({ listenSec: 7 });
    expect(studentTask({ ...task, taskType: 'READ_ALOUD' })).toHaveProperty('prompt', 'SECRET TARGET');
  });
  it('sanitizes both the session task and nested state while retaining server clock and published units', async () => {
    const state = { task, units: [{ index: 0, prompt: task.prompt, listenSec: 7, readSec: 0, prepareSec: 0, answerSec: 12, bufferSec: 0 }], unitIndex: 0, startedAt: Date.now(), done: false, skipped: [] };
    const prisma = { examSession: { findFirst: vi.fn().mockResolvedValue({ id: 'session', status: 'IN_PROGRESS', endsAt: new Date(Date.now() + 60000), items: [{ id: 'item', task, state }] }) }, attempt: { findMany: vi.fn().mockResolvedValue([]) } };
    const result = await new SessionsService(prisma as unknown as PrismaService).get('student', 'session');
    expect(JSON.stringify(result)).not.toMatch(/SECRET|GROUND TRUTH|teacherReference/);
    expect(result.unit?.listenSec).toBe(7);
    expect(state.units[0]?.prompt).toBe('SECRET TARGET');
  });
  it('does not return the private attempt assessment snapshot or repeat prompt snapshot', async () => {
    const prisma = { attempt: { findUnique: vi.fn().mockResolvedValue({ id: 'attempt', userId: 'student', questionIndex: 0, task, assessmentSnapshot: { teacherReference: task.teacherReference }, promptSnapshot: 'SECRET TARGET', recordings: [] }) } };
    const result = await new AttemptsService(prisma as unknown as PrismaService).findOne('student', 'attempt');
    expect(JSON.stringify(result)).not.toMatch(/SECRET|GROUND TRUTH|teacherReference|assessmentSnapshot/);
  });
});
