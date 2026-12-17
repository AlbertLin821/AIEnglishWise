import { PracticeActivitiesService } from './practice-activities.service';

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
    const { service } = setup();
    let state = await service.activities(9, 5);
    expect(state.current).toBe(0);
    expect(state.items[0]).toMatchObject({ preTest: true, scaffolds: [] });
    state = await service.complete(9, 5, 1, 'My pre-test answer.');
    expect(state.current).toBe(1);
    expect(state.items[1]!.scaffolds.map((s) => s.key)).toEqual(['task', 'complexity', 'accuracy']);
    expect(state.items[1]!.scaffolds[2]).toEqual({ key: 'accuracy', text: 'A hint', score: 2 });
    expect(state.items[2]!.scaffolds).toEqual([]);
    expect((await service.activities(9, 5)).items[2]!.scaffolds).toEqual([]);
    state = await service.complete(9, 5, 2, 'Second answer.');
    // Accuracy and complexity reached 3, so only task stays open.
    expect(state.items[2]!.scaffolds).toEqual([{ key: 'task', text: 'T3', score: 2 }]);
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
      'Describe the scene.\nWrite one sentence.\nRequired words: push, wheelchair\nImage description: A hospital corridor',
      'My answer', 'english',
    );
  });

  it('prefers support written from the student answer for the next task', async () => {
    const { service } = setup();
    service.support = jest.fn(async (input) => {
      expect(input.nextTask).toBe('Activity two');
      expect(input.weak.map((row) => row.key).sort()).toEqual(['accuracy', 'complexity', 'task']);
      return { accuracy: '你寫了 "he go"，想想過去式要怎麼改。' };
    });
    const state = await service.complete(9, 5, 1, 'Yesterday he go home.');
    expect(state.items[1]!.scaffolds.find((s) => s.key === 'accuracy')!.text).toBe('你寫了 "he go"，想想過去式要怎麼改。');
    expect(state.items[1]!.scaffolds.find((s) => s.key === 'task')!.text).toBe('T hint');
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

  it('records how many scaffolds each activity had and reports the trend', async () => {
    const { service, grades, db } = setup();
    await service.complete(9, 5, 1, 'Pre-test answer');
    await service.complete(9, 5, 2, 'Second answer');
    await service.complete(9, 5, 3, 'Third answer');
    expect(grades.map((g) => g.scaffoldCount)).toEqual([0, 3, 1]);
    db.practiceActivityGrade.findMany.mockResolvedValue(grades.map((g, i) => ({
      ...g, createdAt: new Date(2026, 11, 17, 0, i), session: { attemptNo: 1, exam: { title: 'Set' } },
    })));
    const history = await service.scaffoldHistory(5);
    expect(history.items.map((i) => [i.preTest, i.scaffoldCount])).toEqual([[true, 0], [false, 3], [false, 1]]);
    expect(history.summary).toEqual({ activities: 2, early: 3, late: 1, change: -67 });
  });

  it('refuses another student', async () => {
    const { service } = setup();
    await expect(service.activities(9, 6)).rejects.toThrow('無權');
  });
});
