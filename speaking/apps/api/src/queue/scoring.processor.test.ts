import { describe, expect, it, vi } from 'vitest';
import { ScoringProcessor } from './scoring.processor.js';
import { parseCafp } from '@speakingwise/ai';

function fixture(text = 'I enjoy the library.') {
  const snapshot = { taskType: 'READ_ALOUD', content: { text: 'I enjoy the library.' }, rubricVersion: 'cafp-v1', questionVersion: 'original-question-hash' };
  const recording = { id: 'recording', objectKey: 'audio', mimeType: 'audio/webm', scoreRequestedAt: new Date(), attempt: { id: 'attempt', status: 'SUBMITTED', userId: 'student', taskId: 'task', questionIndex: 0, promptSnapshot: 'Read this.\nCurrent question:\nRead aloud.', assessmentSnapshot: snapshot, user: { locale: 'VI' } } };
  const db = {
    $queryRaw: vi.fn().mockResolvedValue([{ speakingCredits: 1 }]),
    user: { findFirst: vi.fn().mockResolvedValue({ id: 'teacher' }), update: vi.fn() },
    speakingCreditUse: {
      findUnique: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(0), deleteMany: vi.fn(),
      createMany: vi.fn().mockResolvedValue({ count: 1 }), updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    discussionRound: {findMany:vi.fn().mockResolvedValue([])},
    recording: { findUnique: vi.fn().mockResolvedValue(recording), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    attempt: { update: vi.fn(), findUniqueOrThrow: vi.fn().mockResolvedValue({ task: { isOfficial: false, exam: { createdBy: 'teacher' } } }) }, transcript: { upsert: vi.fn() },
    task: { findUnique: vi.fn().mockResolvedValue({ taskType: 'IELTS_PART_3', prompt: 'Changed after recording.' }) },
    score: { create: vi.fn().mockResolvedValue({ id: 'score' }) },
    feedback: { deleteMany: vi.fn(), createMany: vi.fn() },
  };
  const transactional = { ...db, $transaction: <T>(callback: (tx: typeof db) => Promise<T>) => callback(db) };
  const raw = { overall_evaluation: 'Rõ ràng.', dimension_scores: ['complexity', 'accuracy', 'fluency', 'pragmaticsCohesion'].map(dimension => ({ dimension, score: 3, comment: 'Tốt.', evidence: 'I enjoy the library.' })), revision_feedback: [], revision_exception: 'Không có lỗi cần sửa.' };
  const ai = { name: 'test', transcribe: vi.fn().mockResolvedValue({ text, language: 'en', segments: [], words: [], provider: 'test' }), score: vi.fn().mockImplementation(input => parseCafp(raw, input, 'test', 'fixture-model', 'speaking-cafp-v2')) };
  const realtime = { emitToUser: vi.fn() }, storage = { get: vi.fn().mockResolvedValue(Buffer.alloc(8)) };
  const processor = new ScoringProcessor(transactional as never, storage as never, realtime as never, ai);
  return { processor, db, ai, realtime, snapshot };
}
describe('CAFP processing', () => {
  it('uses the recorded question snapshot, preserves CAFP metadata and normalizes legacy numeric storage', async () => {
    const { processor, db, ai, snapshot } = fixture(); await processor.process({ data: { recordingId: 'recording' } } as never);
    expect(ai.score).toHaveBeenCalledWith(expect.objectContaining({ taskType: 'READ_ALOUD', locale: 'vi', prompt: expect.stringContaining('I enjoy the library.') }));
    const saved = db.score.create.mock.calls[0]![0];
    expect(saved.data.overall).toBe(60); expect(saved.data.details.cafp.overall).toBe(3); expect(saved.data.details.questionSnapshot).toEqual(snapshot);
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: 'teacher' }, data: { speakingCredits: { decrement: 1 } } });
    expect(saved.data.model).toBe('fixture-model'); expect(saved.data.promptVersion).toBe('speaking-cafp-v2');
    expect(db.attempt.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'SCORED' } }));
  });
  it('keeps a valid recording for a later retry when the teacher has no credit', async () => {
    const { processor, db, ai, realtime } = fixture();
    db.$queryRaw.mockResolvedValue([{ speakingCredits: 0 }]);
    await processor.process({ data: { recordingId: 'recording' } } as never);
    expect(ai.score).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
    expect(realtime.emitToUser).toHaveBeenCalledWith('student', 'score:failed', {
      recordingId: 'recording', message: 'SPEAKING_CREDITS_EXHAUSTED',
    });
  });

  it('stores an empty transcript without inventing a score or retrying the model', async () => {
    const { processor, db, ai } = fixture(''); await processor.process({ data: { recordingId: 'recording' } } as never);
    expect(db.transcript.upsert).toHaveBeenCalled(); expect(ai.score).not.toHaveBeenCalled(); expect(db.score.create).not.toHaveBeenCalled();
    expect(db.recording.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'FAILED', error: 'NO_VALID_ANSWER' } }));
  });
  it('marks a malformed model result as failed and leaves scores absent', async () => {
    const { processor, db, ai } = fixture(); ai.score.mockRejectedValueOnce(new Error('CAFP requires exactly four dimensions'));
    await expect(processor.process({ data: { recordingId: 'recording' } } as never)).rejects.toThrow('four dimensions');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.score.create).not.toHaveBeenCalled(); expect(db.attempt.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'FAILED' } }));
  });
  it('never persists a synthetic transcript as student speech or assigns a synthetic score', async () => {
    const { processor, db, ai } = fixture(); ai.transcribe.mockResolvedValueOnce({ text: 'Synthetic demonstration only', language: 'en', segments: [], words: [], provider: 'synthetic' });
    await processor.process({ data: { recordingId: 'recording' } } as never);
    expect(db.transcript.upsert).not.toHaveBeenCalled(); expect(db.score.create).not.toHaveBeenCalled(); expect(ai.score).not.toHaveBeenCalled();
    expect(db.recording.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: { status: 'FAILED', error: 'AI_UNAVAILABLE' } }));
  });
  it('stores transcription in history without requesting or charging for a score', async () => {
    const { processor, db, ai } = fixture(); db.recording.findUnique.mockResolvedValueOnce({ ...await db.recording.findUnique(), scoreRequestedAt: null }).mockResolvedValueOnce({ scoreRequestedAt: null } as never);
    await processor.process({ data: { recordingId: 'recording' } } as never);
    expect(db.transcript.upsert).toHaveBeenCalled(); expect(ai.score).not.toHaveBeenCalled(); expect(db.score.create).not.toHaveBeenCalled();
  });
});
