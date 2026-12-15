import { ConfigService } from '@nestjs/config';
import { ScoringService } from './scoring.service';

describe('practice score draft identity', () => {
  function setup(content = 'Original draft', count = 1) {
    const db: any = { answer: { updateMany: jest.fn().mockResolvedValue({ count }) } };
    const service = new ScoringService(db, new ConfigService());
    const internal = service as any;
    internal.loadWritingSessionBatchPayload = jest.fn().mockResolvedValue({
      sessionId: 1,
      items: [{ answerId: 2, questionId: 51, type: 'essay_writing', studentAnswer: content }],
    });
    internal.callBatchGradingModel = jest.fn().mockResolvedValue({
      raw: JSON.stringify({
        sessions: [{ sessionId: 1, items: [{ answerId: 1, questionId: 1, aiScore: 80, aiFeedback: 'Feedback' }] }],
      }),
      modelUsed: 'fixture',
    });
    return { service, db, internal };
  }
  it('refuses a different draft before requesting a grade', async () => {
    const { service, db, internal } = setup('Edited draft');
    await expect(service.runPracticeScoreForAnswer(1, 2, 'Original draft')).rejects.toMatchObject({ status: 409 });
    expect(internal.callBatchGradingModel).not.toHaveBeenCalled();
    expect(db.answer.updateMany).not.toHaveBeenCalled();
  });
  it('atomically refuses a draft changed while the provider was responding', async () => {
    const { service, db } = setup('Original draft', 0);
    await expect(service.runPracticeScoreForAnswer(1, 2, 'Original draft')).rejects.toMatchObject({ status: 409 });
    expect(db.answer.updateMany.mock.calls[0][0].where).toEqual({ id: 2, sessionId: 1, content: 'Original draft' });
  });
  it('persists a grade only against the exact input draft', async () => {
    const { service, db } = setup();
    await expect(service.runPracticeScoreForAnswer(1, 2, 'Original draft')).resolves.toMatchObject({ aiScore: 80, model: 'fixture' });
    expect(db.answer.updateMany).toHaveBeenCalledWith({
      where: { id: 2, sessionId: 1, content: 'Original draft' },
      data: expect.objectContaining({ aiScore: 80, aiFeedback: 'Feedback', aiModel: 'fixture' }),
    });
  });
  it('rejects a response that uses a database answer ID instead of the requested ID', async () => {
    const { service, db, internal } = setup();
    internal.callBatchGradingModel.mockResolvedValue({
      raw: JSON.stringify({ sessions: [{ sessionId: 1, items: [{ answerId: 2, questionId: 1, aiScore: 90, aiFeedback: 'Wrong answer' }] }] }),
      modelUsed: 'fixture',
    });
    await expect(service.runPracticeScoreForAnswer(1, 2, 'Original draft')).rejects.toThrow('item mismatch');
    expect(db.answer.updateMany).not.toHaveBeenCalled();
  });
});
