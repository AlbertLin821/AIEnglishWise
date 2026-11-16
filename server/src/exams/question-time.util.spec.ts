import { questionDeadline, questionStartsAt } from './question-time.util';

describe('questionDeadline', () => {
  const start = new Date('2026-11-02T00:00:00.000Z');
  const questions = [{ id: 1, timeLimit: 7 }, { id: 2, timeLimit: 3 }];

  it('uses cumulative deadlines so reload does not reset a question', () => {
    expect(questionDeadline(start, questions, 1)).toBe(start.getTime() + 7 * 60_000);
    expect(questionDeadline(start, questions, 2)).toBe(start.getTime() + 10 * 60_000);
    expect(questionStartsAt(start, questions, 2)).toBe(start.getTime() + 7 * 60_000);
  });

  it('keeps legacy exams without question limits on whole exam timing', () => {
    expect(questionDeadline(start, [{ id: 1, timeLimit: null }], 1)).toBeNull();
  });
});
