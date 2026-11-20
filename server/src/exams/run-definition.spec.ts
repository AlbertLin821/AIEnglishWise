import { applyRunDefinition, applyAnswerDefinitions, runQuestions } from './run-definition';

describe('immutable writing run definitions', () => {
  const content = { exam: { title: 'Original', endTime: '2026-12-01T00:00:00.000Z', aiSettings: { scorePrompt: 'private' } }, questions: [{ id: 3, content: 'Original question', answer: 'private key', maxPoints: 100, type: 'essay_writing' }] };
  const db = { examSessionDefinition: { findUnique: jest.fn().mockResolvedValue({ content }) } } as any;
  it('keeps student projections private and updates original references used by result serializers', async () => {
    const exam = { title: 'Changed', endTime: new Date(), questions: [{ id: 3, content: 'Changed' }] };
    const session = { id: 1, exam, answers: [{ questionId: 3, question: { id: 3, content: 'Changed' } }] };
    await applyRunDefinition(db, session);
    expect(exam.title).toBe('Original'); expect(exam.endTime.toISOString()).toBe(content.exam.endTime);
    expect(JSON.stringify(session)).not.toContain('private'); expect(session.answers[0].question.content).toBe('Original question');
  });
  it('grades objective and AI batches with the original private answer key and rubric fields', async () => {
    const answers = [{ sessionId: 1, questionId: 3, question: { id: 3, answer: 'changed', type: 'multiple_choice', maxPoints: 7 } }];
    await applyAnswerDefinitions(db, answers);
    expect(answers[0].question).toMatchObject({ answer: 'private key', type: 'essay_writing', maxPoints: 100 });
    expect(await runQuestions(db, 1, [{ id: 3, content: 'Changed' }, { id: 4, content: 'New question' }])).toEqual([{ id: 3, content: 'Original question' }]);
  });
});
