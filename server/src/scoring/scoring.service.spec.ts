import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ScoringService, classifyAiScoringError } from './scoring.service';
import { PrismaService } from '../prisma/prisma.service';

describe('classifyAiScoringError', () => {
  it('detects rate limit / quota', () => {
    expect(classifyAiScoringError(new Error('429 quota exceeded'))).toBe('rate_limit');
    expect(classifyAiScoringError(new Error('RESOURCE_EXHAUSTED'))).toBe('rate_limit');
    expect(classifyAiScoringError(new Error('Too Many Requests'))).toBe('rate_limit');
  });

  it('detects provider errors', () => {
    expect(classifyAiScoringError(new Error('500 INTERNAL'))).toBe('provider');
  });

  it('defaults to other', () => {
    expect(classifyAiScoringError(new Error('weird'))).toBe('other');
  });
});

describe('ScoringService', () => {
  let service: ScoringService;
  const mockPrisma = {
    $executeRaw: jest.fn(async (query: TemplateStringsArray) => query[0].includes('activity_graded_at') ? 1 : 0),
    $queryRaw: jest.fn().mockResolvedValue([{ role: 'admin', ok: true }]),
    examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
    answer: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({}),
    },
    examSession: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ exam: { aiSettings: null }, aiSettingsSnapshot: null }),
      update: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return arg(mockPrisma);
      }
      return Promise.all(arg as unknown[]);
    }),
    exam: {
      findFirst: jest.fn().mockResolvedValue({ id: 1, examClasses: [] }),
    },
    student: {
      findUnique: jest.fn().mockResolvedValue({ id: 1, classes: [] }),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoringService,
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, def?: string) => {
              if (key === 'AI_MODEL') return 'gemini-2.5-flash';
              return def;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(ScoringService);
  });

  afterEach(() => {
    const timer = (service as any).writingQueueTimer as ReturnType<typeof setTimeout> | null;
    if (timer) {
      clearTimeout(timer);
      (service as any).writingQueueTimer = null;
    }
  });

  it.each(['zh-TW', 'en', 'vi'] as const)('validates complete single-language batch results for %s', feedbackLanguage => {
    const text = { 'zh-TW': 'ZH: 請補充支持論點的例子。', en: 'EN: Add an example supporting the claim.', vi: 'VI: Hãy thêm ví dụ để hỗ trợ ý kiến.' }[feedbackLanguage];
    const field = { 'zh-TW': 'overallFeedbackZh', en: 'overallFeedbackEn', vi: 'overallFeedbackVi' }[feedbackLanguage];
    const expected = [{ sessionId: 1, aiSettings: { feedbackLanguage }, items: [{ answerId: 10, questionId: 20, type: 'essay_writing', maxPoints: 100 }] }];
    const row = { sessionId: 1, overallFeedbackEn: '', overallFeedbackZh: '', overallFeedbackVi: '', [field]: text.slice(4), items: [{ answerId: 10, questionId: 20, aiScore: 80, aiFeedback: text }] };
    const parse = (value: unknown) => (service as any).parseWritingBatchResponse(JSON.stringify({ sessions: [value] }), expected);
    expect(parse(row)[0].items[0].aiFeedback).toBe(text);
    expect(() => parse({ ...row, items: [{ ...row.items[0], aiFeedback: text + '\nEN: Unrequested translation.' }] })).toThrow('single feedback language');
    const extra = field === 'overallFeedbackEn' ? 'overallFeedbackZh' : 'overallFeedbackEn';
    expect(() => parse({ ...row, [extra]: 'Unrequested summary' })).toThrow('single feedback language');
  });

  it('renders nested JSON feedback as readable sectioned text', () => {
    const result = (service as any).normalizeScoreResult(
      {
        feedback: {
          'AI Essay Revision Suggestions': {
            'What You Did Well': ['Clear position.', 'Relevant example.'],
            Introduction: 'Clarify the thesis statement.',
          },
        },
      },
      'gpt-4o-mini',
    );

    expect(result.feedback).toContain('AI Essay Revision Suggestions');
    expect(result.feedback).toContain('What You Did Well');
    expect(result.feedback).toContain('Clear position.');
    expect(result.feedback).toContain('Introduction');
    expect(result.feedback).not.toContain('[object Object]');
  });

  it('builds a compatible low-latency GPT-6 Luna chat request', () => {
    const request = (service as any).buildOpenAiChatRequest(
      'gpt-6-luna',
      'Return JSON.',
      5000,
      { type: 'json_object' },
      0.3,
    );

    expect(request.max_completion_tokens).toBe(5000);
    expect(request.max_tokens).toBeUndefined();
    expect(request.reasoning_effort).toBe('none');
    expect(request.temperature).toBeUndefined();
  });

  it('scoreObjectiveOnly skips essay answers (no AI, no answer update)', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: { questionId?: { in?: number[] } } }) => {
      if (args.where?.questionId?.in) {
        return Promise.resolve([{ questionId: 99, aiScore: null }]);
      }
      return Promise.resolve([
        {
          id: 10,
          content: 'essay text',
          sessionId: 5,
          question: { type: 'essay', content: 'Q?', answer: null },
        },
      ]);
    });
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 5,
      exam: {
        questions: [{ id: 99, type: 'essay' }],
      },
    });

    const spy = jest.spyOn(service, 'scoreAI');
    const results = await service.scoreObjectiveOnly(5);

    expect(spy).not.toHaveBeenCalled();
    expect(mockPrisma.answer.update).not.toHaveBeenCalled();
    expect(results).toEqual([]);
    expect(mockPrisma.examSession.update).not.toHaveBeenCalled();
  });

  it('scoreObjectiveOnly marks graded when exam has no essay questions', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: { questionId?: { in?: number[] } } }) => {
      if (args.where?.questionId?.in) {
        return Promise.resolve([]);
      }
      return Promise.resolve([
        {
          id: 2,
          content: 'A',
          sessionId: 1,
          question: { type: 'multiple_choice', content: 'Q', answer: 'A' },
        },
      ]);
    });
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 1,
      exam: {
        questions: [{ id: 1, type: 'multiple_choice' }],
      },
    });

    const spy = jest.spyOn(service, 'scoreAI');
    await service.scoreObjectiveOnly(1);

    expect(spy).not.toHaveBeenCalled();
    expect(mockPrisma.answer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ aiScore: 100, aiModel: 'system' }),
      }),
    );
    expect(mockPrisma.examSession.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: 'graded' },
    });
  });

  it('scoreObjectiveOnly does not set graded while essay scores still null', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: { questionId?: { in?: number[] } } }) => {
      if (args.where?.questionId?.in) {
        return Promise.resolve([{ questionId: 20, aiScore: null }]);
      }
      return Promise.resolve([
        {
          id: 2,
          content: 'A',
          sessionId: 1,
          question: { type: 'multiple_choice', content: 'Q', answer: 'A' },
        },
        {
          id: 3,
          content: '',
          sessionId: 1,
          question: { type: 'essay', content: 'E', answer: null },
        },
      ]);
    });
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 1,
      exam: {
        questions: [
          { id: 1, type: 'multiple_choice' },
          { id: 20, type: 'essay' },
        ],
      },
    });

    await service.scoreObjectiveOnly(1);

    expect(mockPrisma.examSession.update).not.toHaveBeenCalled();
  });

  it('manualGradeAnswer sets teacher_manual and clamps score', async () => {
    mockPrisma.answer.findUnique.mockResolvedValue({
      id: 3,
      session: { examId: 1, student: { id: 1 } },
    });
    mockPrisma.answer.update.mockResolvedValue({ id: 3, aiModel: 'teacher_manual' });
    mockPrisma.examSession.findUnique.mockResolvedValue({
      id: 1,
      exam: { questions: [] },
    });

    const out = await service.manualGradeAnswer(3, 85.4, '佳', { id: 1, role: 'admin' });

    expect(mockPrisma.answer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 3 },
        data: expect.objectContaining({
          aiScore: 85.4,
          aiModel: 'teacher_manual',
          aiFeedback: '佳',
        }),
      }),
    );
    expect(out).toEqual(expect.objectContaining({ id: 3 }));
  });

  it('scoreSubmittedSession queues writing answers before AI batch starts', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: any }) => {
      if (args.where?.sessionId && args.where?.aiScore === null) {
        return Promise.resolve([]);
      }
      if (args.where?.questionId?.in) {
        return Promise.resolve([]);
      }
      if (args.where?.id?.in) {
        return Promise.resolve([
          {
            id: 11,
            questionId: 101,
            content: 'This is my short answer.',
            writingDurationSeconds: 30,
            wordCount: 5,
            question: {
              id: 101,
              orderNum: 1,
              type: 'essay',
              maxPoints: 50,
              content: 'Write one sentence.',
            },
          },
          {
            id: 12,
            questionId: 102,
            content: 'I agree because academic discussion improves communication.',
            writingDurationSeconds: 120,
            wordCount: 8,
            question: {
              id: 102,
              orderNum: 2,
              type: 'paragraph_writing',
              maxPoints: 50,
              content: 'Discuss your opinion.',
            },
          },
        ]);
      }
      return Promise.resolve([]);
    });
    mockPrisma.answer.upsert
      .mockResolvedValueOnce({ id: 11 })
      .mockResolvedValueOnce({ id: 12 });
    mockPrisma.examSession.findUnique.mockImplementation((args: { include?: any }) => {
      if (args.include?.answers) {
        return Promise.resolve({
          id: 7,
          exam: {
            questions: [
              { id: 101, orderNum: 1, type: 'essay' },
              { id: 102, orderNum: 2, type: 'paragraph_writing' },
            ],
          },
          answers: [
            { questionId: 101, content: 'This is my short answer.', aiScore: null, aiModel: null },
            {
              questionId: 102,
              content: 'I agree because academic discussion improves communication.',
              aiScore: null,
              aiModel: null,
            },
          ],
        });
      }
      return Promise.resolve({
        id: 7,
        exam: {
          questions: [
            { id: 101, type: 'essay' },
            { id: 102, type: 'paragraph_writing' },
          ],
        },
      });
    });
    const callSpy = jest
      .spyOn(service as any, 'callBatchGradingModel')
      .mockResolvedValue({
        modelUsed: 'gemini-test',
        raw: JSON.stringify({ sessions: [] }),
      });

    const out = await service.scoreSubmittedSession(7, true);

    expect(out.writing).toEqual({ queued: 2 });
    expect(callSpy).not.toHaveBeenCalled();
    expect(mockPrisma.answer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ aiModel: 'ai_queued' }),
      }),
    );
  });

  it('scoreSubmittedSession marks blank writing answers as zero without AI queue', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: any }) => {
      if (args.where?.sessionId && args.where?.aiScore === null) {
        return Promise.resolve([]);
      }
      if (args.where?.questionId?.in) {
        return Promise.resolve([
          { questionId: 101, aiScore: 0, aiModel: 'system' },
          { questionId: 102, aiScore: 0, aiModel: 'system' },
        ]);
      }
      return Promise.resolve([]);
    });
    mockPrisma.answer.upsert
      .mockResolvedValueOnce({ id: 11, content: '' })
      .mockResolvedValueOnce({ id: 12, content: '' });
    mockPrisma.examSession.findUnique.mockImplementation((args: { include?: any }) => {
      if (args.include?.answers) {
        return Promise.resolve({
          id: 7,
          exam: {
            questions: [
              { id: 101, orderNum: 1, type: 'essay' },
              { id: 102, orderNum: 2, type: 'paragraph_writing' },
            ],
          },
          answers: [],
        });
      }
      return Promise.resolve({
        id: 7,
        exam: {
          questions: [
            { id: 101, type: 'essay' },
            { id: 102, type: 'paragraph_writing' },
          ],
        },
      });
    });

    const out = await service.scoreSubmittedSession(7, true);

    expect(out.writing).toEqual({ queued: 0 });
    expect(mockPrisma.answer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          aiScore: 0,
          aiFeedback: '未作答',
          aiModel: 'system',
        }),
      }),
    );
    expect(mockPrisma.answer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          writingScore: 0,
        }),
      }),
    );
    expect(mockPrisma.examSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: { status: 'graded' },
      }),
    );
  });

  it('recovers persisted writing queue rows on module init', async () => {
    mockPrisma.examSession.findMany.mockResolvedValue([
      {
        id: 77,
        submittedAt: new Date(),
        answers: [
          {
            id: 501,
            content: 'This is a sentence.',
            question: { content: 'Use two words.' },
          },
        ],
      },
    ]);
    const pumpSpy = jest.spyOn(service as any, 'pumpWritingQueue').mockResolvedValue(undefined);

    await service.onModuleInit();
    await new Promise((resolve) => setImmediate(resolve));

    expect(mockPrisma.answer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: [501] }, aiScore: { not: null } }),
        data: { aiModel: 'ai_queued' },
      }),
    );
    expect((service as any).writingJobsBySession.has(77)).toBe(true);
    expect(pumpSpy).toHaveBeenCalled();
  });

  it('queues a scored writing answer without clearing its grade or feedback', async () => {
    mockPrisma.examSession.findUnique.mockResolvedValueOnce({
      id: 80, exam: { createdBy: 5, questions: [{ id: 123, type: 'essay_writing' }] },
      answers: [{ id: 51, questionId: 123, aiScore: 0, aiFeedback: 'Original rubric',
        aiModel: 'teacher_manual', content: 'Submitted draft' }],
    });
    mockPrisma.answer.upsert.mockResolvedValueOnce({ id: 51 });
    await (service as any).prepareWritingAnswersForAiGrading(80, true, 5);
    expect(mockPrisma.answer.upsert).toHaveBeenLastCalledWith(expect.objectContaining({
      update: { aiModel: 'ai_queued', previousGradingModel: 'teacher_manual', gradingTeacherId: 5 },
    }));
  });

  it('gradeWritingAnswersBatch sends multiple sessions in one AI request', async () => {
    mockPrisma.answer.findMany.mockImplementation((args: { where?: any }) => {
      if (args.where?.id?.in?.includes(11)) {
        return Promise.resolve([
          {
            id: 11,
            sessionId: 7,
            questionId: 101,
            content: 'This is my short answer.',
            writingDurationSeconds: 30,
            wordCount: 5,
            question: {
              id: 101,
              orderNum: 1,
              type: 'essay',
              maxPoints: 50,
              content: 'Write one sentence.',
            },
          },
          {
            id: 12,
            sessionId: 7,
            questionId: 102,
            content: 'I agree because academic discussion improves communication.',
            writingDurationSeconds: 120,
            wordCount: 8,
            question: {
              id: 102,
              orderNum: 2,
              type: 'paragraph_writing',
              maxPoints: 50,
              content: 'Discuss your opinion.',
            },
          },
        ]);
      }
      if (args.where?.id?.in?.includes(21)) {
        return Promise.resolve([
          {
            id: 21,
            sessionId: 8,
            questionId: 201,
            content: 'Second student answer.',
            writingDurationSeconds: 45,
            wordCount: 3,
            question: {
              id: 201,
              orderNum: 1,
              type: 'essay',
              maxPoints: 50,
              content: 'Say something.',
            },
          },
        ]);
      }
      if (args.where?.questionId?.in) {
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    });
    mockPrisma.examSession.findUnique.mockImplementation((args: { where?: any; include?: any }) => {
      const sessionId = args.where?.id;
      if (args.include?.exam?.include?.questions) {
        return Promise.resolve({
          id: sessionId,
          exam: {
            questions: sessionId === 7
              ? [
                  { id: 101, type: 'essay' },
                  { id: 102, type: 'paragraph_writing' },
                ]
              : [{ id: 201, type: 'essay' }],
          },
        });
      }
      return Promise.resolve(null);
    });
    const callSpy = jest
      .spyOn(service as any, 'callBatchGradingModel')
      .mockResolvedValue({
        modelUsed: 'gemini-test',
        raw: JSON.stringify({
          sessions: [
            {
              sessionId: 7,
              overallFeedbackEn: 'Solid overall performance with room for more precise grammar.',
              overallFeedbackZh: '整體表現穩定，建議持續加強文法精準度。',
              items: [
                {
                  answerId: 11,
                  questionId: 101,
                  aiScore: 100,
                  aiFeedback:
                    'Q1: affect / health\n\nOriginal: Exercise affect our health.\n\nError Analysis:\nGrammar - The verb should be "affects."\nGrammar - Another subject-verb agreement issue.\n\nScore: 20/20\n\nSpecific Problems and Revision Guidance:\nProblem:\nUse the correct verb form after a singular subject.\n單數主詞後應使用正確動詞形式。',
                  writingScore: null,
                  cefrLevel: null,
                },
                {
                  answerId: 12,
                  questionId: 102,
                  aiScore: 80,
                  aiFeedback: '結構完整，用字可更精準',
                  writingScore: 4,
                  cefrLevel: 'B2',
                },
              ],
            },
            {
              sessionId: 8,
              overallFeedbackEn: 'The answer is understandable but needs fuller development.',
              overallFeedbackZh: '答案大致可理解，但需要更完整的內容發展。',
              items: [
                {
                  answerId: 21,
                  questionId: 201,
                  aiScore: 70,
                  aiFeedback: '內容基本清楚。',
                  writingScore: null,
                  cefrLevel: null,
                },
              ],
            },
          ],
        }),
      });

    await (service as any).gradeWritingAnswersBatch([
      { sessionId: 7, answerIds: [11, 12], attempts: 0, queuedAt: Date.now(), estimatedChars: 1500 },
      { sessionId: 8, answerIds: [21], attempts: 0, queuedAt: Date.now(), estimatedChars: 900 },
    ]);

    expect(callSpy).toHaveBeenCalledTimes(1);
    const prompt = callSpy.mock.calls[0][0] as string;
    expect(prompt).toContain('"sessionId": 7');
    expect(prompt).toContain('"sessionId": 8');
    expect(prompt).toContain('"answerId": 11');
    expect(prompt).toContain('"answerId": 21');
    expect(prompt).toContain('Marked Sentence:');
    expect(prompt).toContain('Revision Suggestions:');
    expect(prompt).toContain('Use HTML underline tags');
    expect(prompt).toContain('Specific Problems and Revision Guidance');
    expect(prompt).toContain('include a full corrected sentence in Revision Suggestions');
    expect(prompt).toContain('Academic Chart Description Assessment');
    expect(prompt).toContain('Email Writing Assessment');
    expect(prompt).toContain('Academic Discussion Writing Assessment');
    expect(prompt).toContain('Task Completion (TC)');
    expect(prompt).toContain('Coherence and Cohesion (CC)');
    expect(prompt).toContain('Lexical Resource (LR)');
    expect(prompt).toContain('Grammatical Range and Accuracy (GRA)');
    expect(prompt).toContain('taskCompletion');
    expect(prompt).toContain('Taiwan Traditional Chinese');
    expect(prompt).toContain('overallFeedbackEn');
    expect(mockPrisma.answer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 11 },
        data: expect.objectContaining({
          aiScore: 75,
          aiFeedback: expect.stringContaining('Score: 15/20'),
          aiModel: 'gemini-test',
        }),
      }),
    );
    expect(mockPrisma.answer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 21 },
        data: expect.objectContaining({ aiScore: 75, aiModel: 'gemini-test' }),
      }),
    );
    expect(mockPrisma.examSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({
          overallFeedbackEn: 'Solid overall performance with room for more precise grammar.',
          overallFeedbackZh: '整體表現穩定，建議持續加強文法精準度。',
        }),
      }),
    );
  });
});


describe('writing queue lifecycle', () => {
  it('finishes queue recovery before initialization resolves', async () => {
    let release!: (rows: never[]) => void;
    const query = new Promise<never[]>(resolve => { release = resolve; });
    const service = new ScoringService({ examSession: { findMany: () => query } } as never, new ConfigService());
    let initialized = false;
    const ready = service.onModuleInit().then(() => { initialized = true; });
    await Promise.resolve();
    expect(initialized).toBe(false);
    release([]);
    await ready;
    expect(initialized).toBe(true);
    service.onModuleDestroy();
  });

  it('cancels scheduled work when the module closes', () => {
    jest.useFakeTimers();
    try {
      const service = new ScoringService({} as never, new ConfigService());
      const pump = jest.spyOn(service as any, 'pumpWritingQueue');
      (service as any).scheduleWritingPump(8000);
      service.onModuleDestroy();
      jest.advanceTimersByTime(10000);
      expect(pump).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
