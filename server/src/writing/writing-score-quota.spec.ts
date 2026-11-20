import { WritingPracticeService } from './writing-practice.service';
import { DEFAULT_AI_SETTINGS } from './ai-settings';

describe('practice AI score quota', () => {
  function setup(scoreLimit = 1) {
    const settings = { ...DEFAULT_AI_SETTINGS, scoreLimit };
    const session = { id: 1, studentId: 10, examId: 20, status: 'in_progress', aiSettingsSnapshot: settings,
      exam: { kind: 'practice', aiSettings: settings } };
    const logs: any[] = [];
    let lock = Promise.resolve();
    const db: any = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      examSession: { findUnique: jest.fn(async () => session), findUniqueOrThrow: jest.fn(async () => session) },
      question: { findFirst: jest.fn(async () => ({ id: 30 })) },
      answer: { upsert: jest.fn(async () => ({ id: 40 })) },
      $queryRaw: jest.fn(),
      aiUsageLog: {
        findMany: jest.fn(async () => logs),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => {
          const row = { ...data, id: logs.length + 1, aiResponse: null, createdAt: new Date() };
          logs.push(row); return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = logs.find((item) => item.id === where.id);
          Object.assign(row, data); return row;
        }),
        deleteMany: jest.fn(async ({ where }: any) => {
          const index = logs.findIndex((item) => item.id === where.id && item.aiResponse == null);
          if (index >= 0) logs.splice(index, 1);
          return { count: index >= 0 ? 1 : 0 };
        }),
      },
    };
    db.$transaction = (fn: any) => {
      const next = lock.then(() => fn(db)); lock = next.catch(() => undefined); return next;
    };
    const ai: any = { runPracticeScoreForAnswer: jest.fn(async () => ({ aiScore: 80, aiFeedback: 'Feedback',
      writingScore: 4, cefrLevel: 'B1', rubricSubscores: null, model: 'test' })) };
    return { service: new WritingPracticeService(db, ai), ai, logs };
  }

  it('reserves a round before scoring and blocks concurrent requests', async () => {
    const { service, ai } = setup();
    let finish!: (result: any) => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => { started = resolve; });
    ai.runPracticeScoreForAnswer.mockImplementationOnce(() => { started(); return new Promise((resolve) => { finish = resolve; }); });
    const first = service.aiScore(1, 10, 30, 'Draft');
    await ready;
    await expect(service.aiScore(1, 10, 30, 'Another draft')).rejects.toThrow('正在產生中');
    finish({ aiScore: 80, aiFeedback: 'Feedback', writingScore: 4, cefrLevel: 'B1', rubricSubscores: null });
    await first;
    await expect(service.aiScore(1, 10, 30, 'Third draft')).rejects.toThrow('次數已用完');
    expect(ai.runPracticeScoreForAnswer).toHaveBeenCalledTimes(1);
  });

  it('releases a failed reservation for retry', async () => {
    const { service, ai, logs } = setup();
    ai.runPracticeScoreForAnswer.mockRejectedValueOnce(new Error('Provider failed'));
    await expect(service.aiScore(1, 10, 30, 'Draft')).rejects.toMatchObject({ status: 503, message: expect.stringContaining('未扣除次數') });
    expect(logs).toHaveLength(0);
    await expect(service.aiScore(1, 10, 30, 'Draft')).resolves.toMatchObject({ aiScore: 80 });
  });

  it('allows an entered limit greater than three', async () => {
    const { service, ai } = setup(4);
    for (let round = 0; round < 4; round++) await service.aiScore(1, 10, 30, `Draft ${round}`);
    await expect(service.aiScore(1, 10, 30, 'One more')).rejects.toThrow('次數已用完');
    expect(ai.runPracticeScoreForAnswer).toHaveBeenCalledTimes(4);
  });
});
