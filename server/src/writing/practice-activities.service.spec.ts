import { PracticeActivitiesService } from './practice-activities.service';
import * as model from './efl-model';
import { CRITERIA } from './practice-scaffolds';

function setup(threshold?: number) {
  const questions = [
    { id: 1, type: 'paragraph_writing', orderNum: 1, content: 'Pre-test prompt', contentHtml: null, contentJson: null },
    { id: 2, type: 'paragraph_writing', orderNum: 2, content: 'Activity two', contentHtml: null, contentJson: { scaffolds: { pragmatics: 'P hint', accuracy: 'A hint', complexity: 'C hint', task: 'T hint' } } },
    { id: 3, type: 'email_writing', orderNum: 3, content: 'Activity three', contentHtml: null, contentJson: { scaffolds: { accuracy: 'A3', task: 'T3' } } },
  ];
  const grades: any[] = [];
  const db: any = {
    examSession: { findUnique: jest.fn(async () => ({ id: 9, studentId: 5, examId: 7, status: 'in_progress', aiSettingsSnapshot: threshold ? { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', scaffoldThreshold: threshold } : null, exam: { id: 7, kind: 'practice', aiSettings: null } })) },
    examSessionDefinition: { findUnique: jest.fn(async () => null) },
    question: { findMany: jest.fn(async () => questions) },
    practiceActivityGrade: {
      findMany: jest.fn(async () => grades),
      create: jest.fn(async ({ data }) => { grades.push(data); return data; }),
    },
  };
  const service = new PracticeActivitiesService(db);
  service.support = jest.fn(async () => { throw new Error('offline'); });
  const scores: Record<number, number[]> = { 1: [4, 2, 2, 2], 2: [4, 4, 3, 2] };
  service.grade = jest.fn(async (prompt: string) => {
    const s = prompt === 'Pre-test prompt' ? scores[1]! : scores[2]!;
    return { rows: (['pragmatics', 'accuracy', 'complexity', 'task'] as const).map((key, i) => ({ key, score: s[i]!, zh: '說明', en: 'note' })), level: 'B1', model: 'm', promptVersion: 'p' };
  });
  return { service, db, grades };
}

describe('PracticeActivitiesService', () => {
  it('gives no scaffolds on the pre-test, then only those below the threshold', async () => {
    const { service } = setup(3);
    let state = await service.activities(9, 5);
    expect(state.current).toBe(0);
    expect(state.items[0]).toMatchObject({ preTest: true, scaffolds: [] });
    state = await service.complete(9, 5, 1, 'My pre-test answer.');
    expect(state.current).toBe(1);
    expect(state.items[1]!.scaffolds.map((s) => s.key)).toEqual(['task', 'complexity', 'accuracy']);
    expect(state.items[1]!.scaffolds[2]).toEqual({ key: 'accuracy', text: expect.stringMatching(/^A hint\n.*例如/), score: 2 });
    expect(state.items[2]!.scaffolds).toEqual([]);
    expect((await service.activities(9, 5)).items[2]!.scaffolds).toEqual([]);
    state = await service.complete(9, 5, 2, 'Second answer.');
    // Accuracy and complexity reached 3, so only task stays open.
    expect(state.items[2]!.scaffolds).toEqual([{ key: 'task', text: expect.stringMatching(/^T3\n.*例如/), score: 2 }]);
  });

  it('grades against the required words and directions without sending hidden scaffolds', async () => {
    const { service, db } = setup();
    db.question.findMany.mockResolvedValue([{
      id: 1, type: 'essay', content: 'Describe the scene.', word1: 'push', word2: 'wheelchair',
      imageAlt: 'A hospital corridor', answer: 'PRIVATE',
      contentJson: { directionsHtml: '<p>Write one sentence.</p>', scaffolds: { task: 'PRIVATE' } },
    }]);
    await service.complete(9, 5, 1, 'My answer');
    expect(service.grade).toHaveBeenCalledWith(
      'Describe the scene.\nWrite one sentence.\nPicture: A hospital corridor\nRequired words: push, wheelchair',
      'My answer', 'english',
    );
  });

  it('shows saved five-dimension mediation on the next activity, while counting only supported dimensions', async () => {
    const { service, grades } = setup(5);
    const quote = 'I was sick.';
    const scores = [4, 2, 3, 1, 4];
    service.grade = jest.fn(async () => ({
      rows: CRITERIA.map((key, i) => ({ key, score: scores[i], max_score: 4 as const, quote, zh: '上一題的評語', en: 'Comment' })),
      model: 'test', level: 'B1', promptVersion: 'writing-da-2.0.0',
    }));
    const generate = jest.fn().mockRejectedValue(new Error('offline'));
    const client = jest.spyOn(model, 'eflModel').mockReturnValue({ generate, models: [] });
    try {
      const result = await service.complete(9, 5, 1, quote);
      expect(result.threshold).toBe(4);
      expect(result.items[0]).not.toHaveProperty('dimensions');
      expect(result.items[0].grade?.rows[0]).not.toHaveProperty('mediation');
      expect(result.items[1]).toMatchObject({
        overall_summary: expect.stringContaining('語言準確度'),
        dimensions: [
          expect.objectContaining({ key: 'content_task_completion', score: 4, needs_support: false, diagnosis: expect.stringContaining('獨立完成') }),
          expect.objectContaining({ key: 'organization_coherence', score: 2, needs_support: true }),
          expect.objectContaining({ key: 'complexity', score: 3, needs_support: true, action_hint: expect.stringContaining('Although') }),
          expect.objectContaining({ key: 'accuracy', score: 1, needs_support: true, quote }),
          expect.objectContaining({ key: 'pragmatic_appropriateness', max_score: 4, needs_support: false }),
        ],
        scaffolds: [{ key: 'organization', text: '' }, { key: 'complexity', text: 'C hint' }, { key: 'accuracy', text: 'A hint' }],
      });
      expect(JSON.stringify(result.items[1])).not.toContain('P hint');
      expect(result.items[2]).not.toHaveProperty('dimensions');
      expect((await service.activities(9, 5)).items).toEqual(result.items);
      expect(generate).toHaveBeenCalledTimes(1);
      await service.complete(9, 5, 2, quote);
      expect(grades.map((g) => g.scaffoldCount)).toEqual([0, 3]);
    } finally {
      client.mockRestore();
    }
  });

  it('prefers support written from the student answer for the next task', async () => {
    const { service } = setup();
    service.support = jest.fn(async (input) => {
      expect(input.nextTask).toBe('Activity two');
      expect(input.weak.map((row) => row.key).sort()).toEqual(['accuracy', 'complexity', 'task']);
      return { accuracy: { mistake: '你在上一次的練習中，講昨天的事動詞沒有變。', examples: ['Yesterday he go home.'], steps: ['先圈出時間詞。'] } };
    });
    const state = await service.complete(9, 5, 1, 'Yesterday he go home.');
    // The guide comes with the teacher's own scaffold, unpadded.
    expect(state.items[1]!.scaffolds.find((s) => s.key === 'accuracy')).toMatchObject({ text: 'A hint', guide: { examples: ['Yesterday he go home.'], steps: ['先圈出時間詞。'] } });
    expect(state.items[1]!.scaffolds.find((s) => s.key === 'task')!.text).toContain('T hint');
  });

  it('uses the teacher threshold', async () => {
    const { service } = setup(5);
    const state = await service.complete(9, 5, 1, 'Answer');
    expect(state.threshold).toBe(5);
    expect(state.items[1]!.scaffolds).toHaveLength(4);
  });

  it('keeps activities in order and grades each once', async () => {
    const { service } = setup();
    await expect(service.complete(9, 5, 2, 'Skip ahead')).rejects.toThrow('依序');
    await expect(service.complete(9, 5, 1, '   ')).rejects.toThrow('作答');
    await service.complete(9, 5, 1, 'Answer');
    await expect(service.complete(9, 5, 1, 'Again')).rejects.toThrow('已經評分');
  });

  it('does not spend an assessment request on an email with only the recipient and subject', async () => {
    const { db, service } = setup();
    db.question.findMany.mockResolvedValue([{ id: 1, type: 'email_writing', content: 'Ask for an extension.' }]);
    await expect(service.complete(9, 5, 1, 'To: professor@example.org\r\nSubject: Extension\r\n\r\n ')).rejects.toThrow('郵件正文');
    expect(service.grade).not.toHaveBeenCalled();
  });

  it('records how many scaffolds each activity had and reports the trend', async () => {
    const { service, grades, db } = setup();
    await service.complete(9, 5, 1, 'Pre-test answer');
    await service.complete(9, 5, 2, 'Second answer');
    await service.complete(9, 5, 3, 'Third answer');
    // At the default threshold of four, complexity (3) still needs a guide
    // even with no teacher text and the AI writer offline.
    const third = (await service.activities(9, 5)).items[2]!;
    expect(third.scaffolds.find(s => s.key === 'complexity')?.text).toContain('Although');
    expect(grades.map((g) => g.scaffoldCount)).toEqual([0, 3, 2]);
    db.practiceActivityGrade.findMany.mockResolvedValue(grades.map((g, i) => ({
      ...g, createdAt: new Date(2026, 11, 17, 0, i), session: { attemptNo: 1, exam: { title: 'Set' } },
    })));
    const history = await service.scaffoldHistory(5);
    expect(history.items.map((i) => [i.preTest, i.scaffoldCount])).toEqual([[true, 0], [false, 3], [false, 2]]);
    expect(history.summary).toEqual({ activities: 2, early: 3, late: 2, change: -33 });
  });

  it('refuses another student', async () => {
    const { service } = setup();
    await expect(service.activities(9, 6)).rejects.toThrow('無權');
  });

  it('reports the pre-test as pending while its first activity has no grade', async () => {
    const { service } = setup();
    await expect(service.preTestPending(9, 7)).resolves.toBe(true);
  });

  it('reports the pre-test as done once its first activity is graded', async () => {
    const { service, grades } = setup();
    grades.push({ sessionId: 9, questionId: 1 });
    await expect(service.preTestPending(9, 7)).resolves.toBe(false);
  });

  it('unlocks advice only for later activities once the pre-test is graded', async () => {
    const { service, grades } = setup();
    await expect(service.adviceBlocked(9, 7, 2)).resolves.toBe(true);
    grades.push({ sessionId: 9, questionId: 1 });
    await expect(service.adviceBlocked(9, 7, 1)).resolves.toBe(true);
    await expect(service.adviceBlocked(9, 7, 2)).resolves.toBe(false);
  });

  it('never reports a pending pre-test for an EFL run', async () => {
    const { service, db } = setup();
    db.examSession.findUnique.mockResolvedValue({ id: 9, studentId: 5, examId: 7, status: 'in_progress', aiSettingsSnapshot: { policy: 'efl-v2' }, exam: { id: 7, kind: 'practice', aiSettings: null } });
    await expect(service.preTestPending(9, 7)).resolves.toBe(false);
  });
});
