import { WritingPracticeService } from './writing-practice.service';

describe('whole-paper grading', () => {
  it('prevents an old client from grading a single draft before submission', async () => {
    const db = {
      examSessionDefinition: { findUnique: jest.fn().mockResolvedValue(null) },
      examSession: { findUnique: jest.fn().mockResolvedValue({ id: 1, studentId: 10, exam: { kind: 'practice' }, status: 'in_progress' }) },
    };
    const ai = { runPracticeScoreForAnswer: jest.fn() };
    const service = new WritingPracticeService(db as never, ai as never);
    await expect(service.aiScore(1, 10, 30, 'Draft')).rejects.toThrow('整份考卷');
    expect(ai.runPracticeScoreForAnswer).not.toHaveBeenCalled();
  });
});
