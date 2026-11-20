import { describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import { RecordingsService } from './recordings.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';

describe('saved recording audio', () => {
  it('沒有錄音授權的舊作答不能繞過額度直接上傳', async () => {
    const updateRecording = vi.fn().mockResolvedValue({});
    const updateAttempt = vi.fn().mockResolvedValue({});
    const add = vi.fn();
    const service = new RecordingsService(
      {
        attempt: {
          findUnique: vi.fn().mockResolvedValue({ userId: 'current-user' }),
          update: updateAttempt,
        },
        recording: {
          create: vi.fn().mockResolvedValue({ id: 'recording-id' }),
          update: updateRecording,
        },
        $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
      } as unknown as PrismaService,
      {
        buildKey: () => 'own-audio.webm',
        put: vi.fn().mockRejectedValue(new Error('Storage unavailable')),
      } as unknown as StorageService,
      { add } as unknown as Queue,
    );
    const file = {
      buffer: Buffer.from('audio'),
      mimetype: 'audio/webm',
      size: 5,
    } as Express.Multer.File;
    await expect(
      service.upload('current-user', 'attempt-id', file, { durationMs: 1000, runId: '11111111-1111-4111-8111-111111111111' }),
    ).rejects.toMatchObject({ status: 400, response: expect.objectContaining({ code: 'RECORDING_RUN_REQUIRED' }) });
    expect(updateRecording).not.toHaveBeenCalled();
    expect(updateAttempt).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
  it('錄音回放先以使用者限制查詢，再讀取儲存空間', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValue({ objectKey: 'users/own/audio.webm', mimeType: 'audio/webm' });
    const get = vi.fn().mockResolvedValue(Buffer.from([1, 2, 3]));
    const service = new RecordingsService(
      { recording: { findFirst } } as unknown as PrismaService,
      { get } as unknown as StorageService,
      {} as Queue,
    );
    const audio = await service.audio('current-user', 'recording-id');
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'recording-id', attempt: { userId: 'current-user' } },
      }),
    );
    expect(get).toHaveBeenCalledWith('users/own/audio.webm');
    expect(audio.buffer).toEqual(Buffer.from([1, 2, 3]));
    expect(audio.mimeType).toBe('audio/webm');
  });

  it.each([null, { objectKey: 'pending', mimeType: 'audio/webm' }])(
    '不存在或未完成上傳的錄音不讀取儲存空間',
    async (recording) => {
      const get = vi.fn();
      const service = new RecordingsService(
        {
          recording: { findFirst: vi.fn().mockResolvedValue(recording) },
        } as unknown as PrismaService,
        { get } as unknown as StorageService,
        {} as Queue,
      );
      await expect(service.audio('current-user', 'recording-id')).rejects.toMatchObject({
        status: 404,
      });
      expect(get).not.toHaveBeenCalled();
    },
  );
});
