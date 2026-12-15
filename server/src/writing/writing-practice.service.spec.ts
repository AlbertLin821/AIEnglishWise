import { ConfigService } from '@nestjs/config';
import { ScoringService } from '../scoring/scoring.service';
import { WritingPracticeService } from './writing-practice.service';
import { DEFAULT_AI_SETTINGS } from './ai-settings';

describe('AI revision quota and recovery', () => {
  function setup(limit = 2) {
    const settings = { ...DEFAULT_AI_SETTINGS, revisionLimit: limit, revisionPrompts: ['ROUND ONE', 'ROUND TWO'], revisionTopics: ['custom', 'custom', 'both'] as typeof DEFAULT_AI_SETTINGS.revisionTopics };
    const session = { id: 1, studentId: 10, examId: 20, status: 'in_progress', aiSettingsSnapshot: settings,
      exam: { kind: 'practice', aiSettings: { ...settings, revisionPrompts: ['CHANGED', 'CHANGED'] } } };
    const rows: any[] = [];
    let lock = Promise.resolve();
    const db: any = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      examSession: { findUnique: jest.fn(async () => session), findUniqueOrThrow: jest.fn(async () => session), update: jest.fn() },
      question: { findFirst: jest.fn(async () => ({ id: 30, type: 'essay_writing', content: 'Task' })) },
      answer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), upsert: jest.fn() },
      $executeRaw: jest.fn().mockResolvedValue(0),
    $queryRaw: jest.fn().mockResolvedValue([{ role: 'admin', ok: true }]),
      aiUsageLog: { create: jest.fn(async () => ({ id: 90 })), findMany: jest.fn(async () => []) },
      aiRevisionAttempt: {
        findFirst: jest.fn(async ({ where }: any) => rows.find((r) => r.requestId === where.requestId)),
        findMany: jest.fn(async () => rows.filter((r) => ['pending', 'succeeded'].includes(r.status))),
        create: jest.fn(async ({ data }: any) => {
          const row = { ...data, id: rows.length + 1, status: 'pending', feedback: null, usageLogId: null, model: null, createdAt: new Date() };
          rows.push(row); return { ...row };
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matching = rows.filter((r) => r.status === where.status &&
            (where.id === undefined || r.id === where.id) &&
            (!where.createdAt || r.createdAt < where.createdAt.lt));
          matching.forEach((r) => Object.assign(r, data)); return { count: matching.length };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id); Object.assign(row, data); return { ...row };
        }),
      },
    };
    db.$transaction = (fn: any) => {
      const next = lock.then(() => fn(db)); lock = next.catch(() => undefined); return next;
    };
    const ai = { scoreAI: jest.fn(async (_prompt: string) => ({ feedback: 'EN: Revise. ZH: 請修改。', model: 'test' })) };
    return { service: new WritingPracticeService(db, ai as any), db, ai, rows, session };
  }

  it('uses frozen prompts in order, returns cached results and rejects excess calls', async () => {
    const { service, ai } = setup();
    const first = await service.aiRevision(1, 10, 30, 'First draft', 'request-1');
    expect(await service.aiRevision(1, 10, 30, 'First draft', 'request-1')).toEqual(first);
    await service.aiRevision(1, 10, 30, 'Second draft', 'request-2');
    await expect(service.aiRevision(1, 10, 30, 'Third draft', 'request-3')).rejects.toThrow('次數已用完');
    expect(ai.scoreAI).toHaveBeenCalledTimes(2);
    expect(ai.scoreAI.mock.calls[0][0]).toContain('ROUND ONE');
    expect(ai.scoreAI.mock.calls[1][0]).toContain('ROUND TWO');
    expect(ai.scoreAI.mock.calls[1][0]).toContain('First draft');
    expect(ai.scoreAI.mock.calls[1][0]).not.toContain('CHANGED');
    expect(await service.revisionState(1, 10, 30)).toMatchObject({ limit: 2, used: 2, pending: false, history: [{ round: 1 }, { round: 2 }] });
  });

  it('enforces a one-round limit and rejects altered replay content', async () => {
    const { service, ai } = setup(1);
    await service.aiRevision(1, 10, 30, 'Draft', 'one');
    await expect(service.aiRevision(1, 10, 30, 'Changed', 'one')).rejects.toThrow('內容不同');
    await expect(service.aiRevision(1, 10, 30, 'Draft', 'two')).rejects.toThrow('次數已用完');
    expect(ai.scoreAI).toHaveBeenCalledTimes(1);
  });

  it('caps a legacy four-round setting at three', async () => {
    const { service, ai } = setup(4);
    for (let round = 1; round <= 3; round++) {
      await service.aiRevision(1, 10, 30, `Draft ${round}`, `request-${round}`);
    }
    await expect(service.aiRevision(1, 10, 30, 'Extra draft', 'request-5')).rejects.toThrow('次數已用完');
    expect(ai.scoreAI).toHaveBeenCalledTimes(3);
  });

  it('does not charge failures and allows a new request to retry the same round', async () => {
    const { service, ai, db } = setup(1);
    ai.scoreAI.mockRejectedValueOnce(new Error('Provider unavailable'));
    await expect(service.aiRevision(1, 10, 30, 'Draft', 'one')).rejects.toMatchObject({ status: 503, message: expect.stringContaining('未扣除次數') });
    expect(db.$executeRaw).not.toHaveBeenCalled();
    expect(await service.revisionState(1, 10, 30)).toMatchObject({ used: 0, pending: false });
    expect(await service.aiRevision(1, 10, 30, 'Draft', 'two')).toMatchObject({ round: 1, status: 'succeeded' });
  });

  it('uses one class credit for advice and final grading together, even at the last credit', async () => {
    const { db, session } = setup(1);
    const question = { id: 30, orderNum: 1, type: 'essay_writing', maxPoints: 100, content: 'How does reading help you?' };
    const original = 'Reading help me learn words.';
    const revised = 'Reading helps me learn words. I learned the word orbit in a book about space.';
    const paper = { ...session, exam: { ...session.exam, createdBy: 50, questions: [question] } };
    db.examSession.findUnique.mockResolvedValue(paper);
    db.examSession.findUniqueOrThrow.mockResolvedValue(paper);
    db.question.findFirst.mockResolvedValue(question);
    db.answer.findMany = jest.fn().mockResolvedValueOnce([
      { id: 70, sessionId: 1, questionId: 30, question, content: revised },
    ]).mockResolvedValueOnce([{ questionId: 30, aiScore: 80, aiModel: 'test-model' }]);
    db.answer.update = jest.fn();
    let credits = 1;
    let charged = false;
    db.$queryRaw.mockImplementation(async ([sql]: string[]) => {
      if (sql.includes('SELECT EXISTS')) return [{ ok: charged || credits > 0 }];
      if (sql.includes('AS remaining')) return [{ id: 40, remaining: credits }];
      return [{ id: 1 }];
    });
    db.$executeRaw.mockImplementation(async ([sql]: string[], id: number, teacherId: number) => {
      if (sql.includes('INSERT INTO writing_activity_charges')) {
        expect([id, teacherId]).toEqual([1, 50]);
        if (charged) return 0;
        charged = true;
      } else if (sql.includes('UPDATE classes')) {
        expect(id).toBe(40);
        credits--;
      }
      return 1;
    });
    const config = { get: (name: string) => ({ NKUST_AI_API_KEY: 'test', NKUST_AI_MODEL: 'test-model', NKUST_AI_BASE_URL: 'https://campus.example/v1' } as Record<string, string>)[name] };
    const completion = (data: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] });
    const provider = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion({ feedback: 'EN: Check agreement. ZH: 檢查主詞與動詞。' }))
      .mockResolvedValueOnce(completion({ sessions: [{
        sessionId: 1, overallFeedbackEn: 'Good example.', overallFeedbackZh: '例子具體。', overallFeedbackVi: '',
        items: [{ answerId: 1, questionId: 1, aiScore: 80, writingScore: 4, aiFeedback: 'EN: Clear. ZH: 清楚。' }],
      }] }));
    try {
      const scorer = new ScoringService(db, config as ConfigService);
      const service = new WritingPracticeService(db, scorer);
      const result = await service.aiRevision(1, 10, 30, original, 'request-1');
      expect(result).toMatchObject({ status: 'succeeded', model: 'test-model' });
      expect(credits).toBe(0);
      paper.status = 'submitted';
      await (scorer as any).gradeWritingAnswersBatch([{ sessionId: 1, answerIds: [70] }]);
      expect(provider).toHaveBeenCalledTimes(2);
      expect(String(provider.mock.calls[0][1]?.body)).toContain(original);
      expect(String(provider.mock.calls[1][1]?.body)).toContain(revised);
      expect(db.answer.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 70 }, data: expect.objectContaining({ aiScore: 80, writingScore: 4, aiModel: 'test-model' }),
      }));
      expect(db.examSession.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { status: 'graded' } });
      expect(credits).toBe(0);
    } finally {
      provider.mockRestore();
    }
  });

  it('blocks concurrent distinct requests while returning pending for identical retries', async () => {
    const { service, ai } = setup();
    let finish!: (value: any) => void;
    let started!: () => void;
    const ready = new Promise<void>((resolve) => { started = resolve; });
    ai.scoreAI.mockImplementationOnce(() => { started(); return new Promise((resolve) => { finish = resolve; }); });
    const first = service.aiRevision(1, 10, 30, 'Draft', 'one');
    await ready;
    expect(await service.aiRevision(1, 10, 30, 'Draft', 'one')).toMatchObject({ status: 'pending' });
    await expect(service.aiRevision(1, 10, 30, 'Draft', 'two')).rejects.toThrow('正在產生中');
    finish({ feedback: 'Advice', model: 'test' }); await first;
    expect(ai.scoreAI).toHaveBeenCalledTimes(1);
  });

  it('rejects another student and incomplete Vietnamese output without consuming a round', async () => {
    const { service, ai, session } = setup();
    await expect(service.aiRevision(1, 11, 30, 'Draft', 'one')).rejects.toThrow('無權');
    (session.aiSettingsSnapshot as any).feedbackLanguage = 'en-vi';
    await expect(service.aiRevision(1, 10, 30, 'Draft', 'two')).rejects.toThrow('越南語');
    expect(await service.revisionState(1, 10, 30)).toMatchObject({ used: 0 });
    ai.scoreAI.mockResolvedValueOnce({ feedback: 'EN: Add details. VI: Thêm chi tiết.', model: 'test' });
    expect(await service.aiRevision(1, 10, 30, 'Draft', 'three')).toMatchObject({ round: 1 });
  });
  it.each(['zh-TW', 'en', 'vi'] as const)('does not charge a revision for wrong %s output and preserves the run language', async feedbackLanguage => {
    const { service, ai, session } = setup();
    (session.aiSettingsSnapshot as any).feedbackLanguage = feedbackLanguage;
    ai.scoreAI.mockResolvedValueOnce({ feedback: 'Unlabelled wrong-language result', model: 'test' });
    await expect(service.aiRevision(1, 10, 30, 'English draft', 'failed-language')).rejects.toThrow('指定語言');
    expect(await service.revisionState(1, 10, 30)).toMatchObject({ used: 0 });
    const feedback = { 'zh-TW': 'ZH: 請補充理由。', en: 'EN: Add a supporting reason.', vi: 'VI: Hãy bổ sung lý do.' }[feedbackLanguage];
    ai.scoreAI.mockResolvedValueOnce({ feedback, model: 'test' });
    const result = await service.aiRevision(1, 10, 30, 'English draft', 'correct-language');
    expect(result).toMatchObject({ round: 1, feedback });
  });
});
