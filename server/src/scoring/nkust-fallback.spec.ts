import { ConfigService } from '@nestjs/config';
import { ScoringService } from './scoring.service';
import { PrismaService } from '../prisma/prisma.service';

describe('NKUST priority', () => {
  function setup() {
    const service = new ScoringService({} as PrismaService, new ConfigService({
      NKUST_AI_API_KEY: 'campus-test', NKUST_AI_MODEL: 'campus-model',
      OPENAI_API_KEY: 'backup-test', AI_MODEL: 'gpt-4o-mini',
    }));
    return service;
  }

  it('uses NKUST first and OpenAI after a failure', async () => {
    const service = setup();
    const result = { aiScore: 80 } as any;
    const score = jest.spyOn(service, 'scoreWithOpenAI')
      .mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(result);
    expect(await service.scoreAI('test')).toBe(result);
    expect(score.mock.calls[0][2]).toBe('campus-model');
    expect(score.mock.calls[0][1]).not.toBe((service as any).openai);
    expect(score.mock.calls[1]).toEqual(['test']);
  });

  it('does not call backup when NKUST succeeds', async () => {
    const service = setup();
    jest.spyOn(service, 'scoreWithOpenAI').mockResolvedValue({} as any);
    await service.scoreAI('test');
    expect(service.scoreWithOpenAI).toHaveBeenCalledTimes(1);
  });

  it('uses the independent backup model for batch grading', async () => {
    const service = setup() as any;
    service.callBatchGradingOpenAI = jest.fn()
      .mockRejectedValueOnce(new Error('quota')).mockResolvedValueOnce('{"sessions":[]}');
    expect(await service.callBatchGradingModel('test')).toEqual({ raw: '{"sessions":[]}', modelUsed: 'gpt-4o-mini' });
    expect(service.callBatchGradingOpenAI.mock.calls[0][0]).toBe('campus-model');
    expect(service.callBatchGradingOpenAI.mock.calls[1][0]).toBe('gpt-4o-mini');
  });

  it('falls back when valid JSON fails the grading contract, and validates the fallback too', async () => {
    const service = setup() as any;
    service.callBatchGradingOpenAI = jest.fn().mockResolvedValueOnce('{"language":"wrong"}').mockResolvedValueOnce('{"language":"en"}');
    const validate = jest.fn((raw: string) => { if (JSON.parse(raw).language !== 'en') throw new Error('Wrong language'); });
    expect(await service.callBatchGradingModel('test', validate)).toMatchObject({ raw: '{"language":"en"}', modelUsed: 'gpt-4o-mini' });
    expect(validate).toHaveBeenCalledTimes(2);
    service.callBatchGradingOpenAI.mockResolvedValue('{"language":"wrong"}');
    await expect(service.callBatchGradingModel('test', validate)).rejects.toThrow('Wrong language');
  });
});
