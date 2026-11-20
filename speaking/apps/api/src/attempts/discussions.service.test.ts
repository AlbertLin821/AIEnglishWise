import { describe, expect, it, vi } from 'vitest';
import { DiscussionsService } from './discussions.service.js';

describe('discussion opening audio', () => {
  async function opening(url: string) {
    const assetId = '32d3750a-d12c-45ba-91bc-18220a371347';
    const run = { task: { taskType: 'IELTS_PART_3', examId: 'original-bank', prompt: 'Current prompt', content: {} }, attempt: { assessmentSnapshot: { content: { question: 'Published question', audio: [{ index: 0, url }] } } }, budgetMs: 180000, status: 'RECORDING', role: 'WAITING', expiresAt: new Date(Date.now() + 60000) };
    const findAsset = vi.fn().mockResolvedValue({ id: assetId, objectKey: 'private/published-opening', mimeType: 'audio/wav' });
    const upsert = vi.fn().mockImplementation(async (input: { create: Record<string, unknown> }) => ({ ...input.create, ttsAttempts: 0 }));
    const speak = vi.fn().mockRejectedValue(new Error('Provider not configured'));
    const db = { recordingRun: { findFirst: vi.fn().mockResolvedValue(run) }, taskAsset: { findFirst: findAsset }, discussionRound: { upsert, findUnique: vi.fn().mockImplementation(async () => ({ ...upsert.mock.calls[0]![0].create, ttsAttempts: 3 })) } };
    const service = new DiscussionsService(db as never, {} as never, { speak } as never, {} as never, {} as never);
    const result = await service.opening('student', 'run', 'request');
    return { result, findAsset, upsert, speak, assetId };
  }
  it('uses the published private teacher audio even without a TTS provider', async () => {
    const test = await opening('/speaking/api/task-assets/32d3750a-d12c-45ba-91bc-18220a371347');
    expect(test.findAsset).toHaveBeenCalledWith({ where: { id: test.assetId, examId: 'original-bank', kind: 'audio' } });
    expect(test.upsert.mock.calls[0]![0].create).toMatchObject({ question: 'Published question', examinerAudioKey: 'private/published-opening' });
    expect(test.result.examinerAudioUrl).toBeTruthy();
    expect(test.speak).not.toHaveBeenCalled();
  });
  it('does not fetch an arbitrary external audio URL', async () => {
    const test = await opening('https://outside.example/private-audio');
    expect(test.findAsset).not.toHaveBeenCalled();
    expect(test.upsert.mock.calls[0]![0].create).not.toHaveProperty('examinerAudioKey');
  });
});
