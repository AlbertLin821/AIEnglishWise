import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { createRunDefinition } from '../../exams/run-definition';
import { PracticeActivitiesService } from '../practice-activities.service';
import { CorpusService } from './corpus.service';

function setup() {
  const docs: any[] = [];
  const sentences: any[] = [];
  const calls: string[] = [];
  const db: any = {
    corpusDocument: {
      findMany: jest.fn(async ({ where }: any) => docs.filter((d) => d.teacherId === where.teacherId)),
      findFirst: jest.fn(async ({ where }: any) => docs.find((d) => d.id === where.id && d.teacherId === where.teacherId) ?? null),
      create: jest.fn(async ({ data }: any) => { const doc = { id: docs.length + 1, updatedAt: new Date(0), ...data }; docs.push(doc); calls.push('doc.create'); return doc; }),
      update: jest.fn(async ({ where, data }: any) => { const doc = docs.find((d) => d.id === where.id); Object.assign(doc, data); calls.push('doc.update'); return doc; }),
      delete: jest.fn(async ({ where }: any) => { docs.splice(docs.findIndex((d) => d.id === where.id), 1); calls.push('doc.delete'); }),
    },
    corpusSentence: {
      deleteMany: jest.fn(async () => { calls.push('sentence.deleteMany'); }),
      createMany: jest.fn(async ({ data }: any) => { sentences.push(...data); calls.push('sentence.createMany'); }),
      findMany: jest.fn(async () => []),
    },
  };
  db.$transaction = jest.fn(async (run: any) => run(db));
  return { service: new CorpusService(db, {} as any), db, docs, sentences, calls };
}
const teacher = { id: 7, role: 'teacher' };
const other = { id: 8, role: 'teacher' };

describe('CorpusService documents', () => {
  it('splits a pasted text into sentences and stores their stems', async () => {
    const { service, sentences, db } = setup();
    const saved = await service.create(teacher, { title: '  Emails  ', category: ' 商務 Email ', content: 'Thank you for your patience. I apologize for the delay.' });
    expect(saved).toMatchObject({ id: 1, title: 'Emails', category: '商務 Email', wordCount: 10, sentenceCount: 2 });
    expect(sentences[1]).toEqual({ documentId: 1, orderNum: 1, text: 'I apologize for the delay.', stems: ['i', 'apologiz', 'for', 'the', 'delai'] });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a blank title', { title: '   ', content: 'One sentence.' }],
    ['a text with no English sentence', { title: 'T', content: '這是中文。\n12345' }],
    ['a text over the limit', { title: 'T', content: 'a '.repeat(150_001) }],
    ['a title over the limit', { title: 'x'.repeat(121), content: 'One sentence.' }],
  ])('refuses %s and writes nothing', async (_name, input) => {
    const { service, calls } = setup();
    await expect(service.create(teacher, input)).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toEqual([]);
  });

  it('replaces the sentences on edit, inside one transaction, and keeps them when the new text is empty', async () => {
    const { service, calls, db } = setup();
    await service.create(teacher, { title: 'T', content: 'Old sentence.' });
    calls.length = 0;
    const saved = await service.update(teacher, 1, { title: 'T2', content: 'New one. New two.' });
    expect(saved).toMatchObject({ title: 'T2', sentenceCount: 2 });
    expect(calls).toEqual(['doc.update', 'sentence.deleteMany', 'sentence.createMany']);
    expect(db.corpusSentence.deleteMany).toHaveBeenCalledWith({ where: { documentId: 1 } });
    calls.length = 0;
    await expect(service.update(teacher, 1, { title: 'T2', content: '這是中文。' })).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toEqual([]);
  });

  it('drops NUL characters from the content, title and category before saving', async () => {
    const { service, docs, sentences } = setup();
    await service.create(teacher, { title: 'T\u0000itle', category: 'C\u0000at', content: 'H\u0000ello there.\u0000 Good bye.' });
    expect(docs[0]).toMatchObject({ title: 'Title', category: 'Cat', content: 'Hello there. Good bye.' });
    expect(sentences.map((s) => s.text)).toEqual(['Hello there.', 'Good bye.']);
  });

  it('hides another teacher’s documents', async () => {
    const { service } = setup();
    await service.create(teacher, { title: 'Mine', category: 'B', content: 'One sentence here.' });
    await service.create(teacher, { title: 'Mine 2', category: 'A', content: 'Two words.' });
    await expect(service.get(other, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(other, 1, { title: 'x', content: 'Y z.' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(other, 1)).rejects.toBeInstanceOf(NotFoundException);
    expect((await service.list(other)).documents).toEqual([]);
    const mine = await service.list(teacher);
    expect(mine.totals).toEqual({ documents: 2, words: 5 });
    expect(mine.categories).toEqual(['A', 'B']);
    expect((await service.get(teacher, 1)).content).toBe('One sentence here.');
    expect(await service.remove(teacher, 1)).toEqual({ ok: true });
  });
});

describe('CorpusService teacherSearch', () => {
  it('asks the database for sentences holding every query stem, limited to the teacher', async () => {
    const { service, db } = setup();
    db.corpusSentence.findMany.mockResolvedValue([{ text: 'I apologize for the delay.', stems: ['i', 'apologiz', 'for', 'the', 'delai'], document: { title: 'Emails' } }]);
    const result = await service.teacherSearch(teacher, 'Apologized for');
    expect(db.corpusSentence.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { document: { teacherId: { in: [7] } }, stems: { hasEvery: ['apologiz', 'for'] } },
      take: 2001,
    }));
    expect(result.lines[0]).toEqual({ left: 'I', match: 'apologize for', right: 'the delay.', title: 'Emails' });
  });

  it('marks the result as capped when the database had more candidates than the limit', async () => {
    const { service, db } = setup();
    db.corpusSentence.findMany.mockResolvedValue(Array.from({ length: 2001 }, () => ({ text: 'We agree.', stems: ['we', 'agre'], document: { title: 'D' } })));
    expect((await service.teacherSearch(teacher, 'agree')).capped).toBe(true);
  });

  it('refuses an invalid query without touching the database', async () => {
    const { service, db } = setup();
    await expect(service.teacherSearch(teacher, '道歉')).rejects.toBeInstanceOf(BadRequestException);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
  });
});

describe('CorpusService studentSearch', () => {
  function student(over: any = {}) {
    const events: any[] = [];
    const session = { id: 9, studentId: 5, examId: 4, classId: 3, status: 'in_progress', aiSettingsSnapshot: null,
      exam: { id: 4, kind: 'practice', createdBy: 1, aiSettings: null }, ...over.session };
    const db: any = {
      examSession: { findUnique: jest.fn(async () => (over.missing ? null : session)) },
      examSessionDefinition: { findUnique: jest.fn(async () => over.saved ? { content: createRunDefinition(over.saved) } : null) },
      question: { findFirst: jest.fn(async () => (over.question === null ? null : { id: 22, type: 'email_writing', ...over.question })) },
      teacherClass: { findMany: jest.fn(async () => [{ teacherId: 7 }]) },
      corpusDocument: { count: jest.fn(async () => over.documents ?? 1) },
      corpusSentence: { findMany: jest.fn(async () => [{ text: 'We apologize for the delay.', stems: ['we', 'apologiz', 'for', 'the', 'delai'], document: { title: 'Emails' } }]) },
      writingEvent: { create: jest.fn(async ({ data }: any) => { events.push(data); }) },
    };
    const isPreTest = jest.fn(async () => over.preTest ?? false);
    const preTestPending = jest.fn(async () => over.preTestPending ?? false);
    return { service: new CorpusService(db, { isPreTest, preTestPending } as any), db, events, isPreTest, preTestPending };
  }

  const published = {
    id: 4, kind: 'practice', createdBy: 1, aiSettings: null,
    questions: [{ id: 21, type: 'essay_writing' }, { id: 22, type: 'email_writing' }],
  };
  const switchedOff = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', corpusEnabled: false };

  it('uses the frozen practice and question after the teacher edits the exam and reorders its questions', async () => {
    const { db, events } = student({
      saved: published,
      session: { exam: { id: 4, kind: 'assessment', createdBy: 2, aiSettings: switchedOff } },
      question: { type: 'chinese_writing' },
    });
    db.question.findMany = jest.fn(async () => [{ id: 22 }, { id: 21 }]);
    db.practiceActivityGrade = { findMany: jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ questionId: 21 }]) };
    const service = new CorpusService(db, new PracticeActivitiesService(db));
    await expect(service.studentSearch(9, 5, 21, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(events).toHaveLength(0);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
    expect((await service.studentSearch(9, 5, 22, 'apologize')).total).toBe(1);
    expect(db.examSessionDefinition.findUnique).toHaveBeenCalledWith({ where: { sessionId: 9 } });
    expect(db.question.findFirst).not.toHaveBeenCalled();
    expect(db.corpusSentence.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { document: { teacherId: { in: [7, 1] } }, stems: { hasEvery: ['apologiz'] } },
    }));
    expect(events).toHaveLength(1);
  });

  it.each([
    ['a frozen assessment now republished as practice', { ...published, kind: 'assessment' }],
    ['a question added after the attempt began', { ...published, questions: published.questions.slice(0, 1) }],
    ['a frozen Chinese question now changed to English', { ...published, questions: [{ id: 22, type: 'chinese_writing' }] }],
    ['a frozen practice with lookup disabled', { ...published, aiSettings: switchedOff }],
  ])('does not allow %s through the current draft', async (_name, saved) => {
    const { service, db, events } = student({ saved });
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.question.findFirst).not.toHaveBeenCalled();
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
    expect(events).toHaveLength(0);
  });

  it('honours the attempt switch even if its publication enabled lookup', async () => {
    const { service, events } = student({ saved: published, session: { aiSettingsSnapshot: switchedOff } });
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(events).toHaveLength(0);
  });

  it('refuses with 403 while the pre-test is still unanswered, even for another question id', async () => {
    const { service, db, events, preTestPending } = student({ preTestPending: true });
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(preTestPending).toHaveBeenCalledWith(9, 4);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('searches the class teachers\u2019 and the creator\u2019s documents and logs the search', async () => {
    const { service, db, events, isPreTest } = student();
    const result = await service.studentSearch(9, 5, 22, 'apologize');
    expect(result.total).toBe(1);
    expect(db.corpusSentence.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { document: { teacherId: { in: [7, 1] } }, stems: { hasEvery: ['apologiz'] } },
    }));
    expect(isPreTest).toHaveBeenCalledWith(9, 4, 22);
    expect(db.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 22, examId: 4 } }));
    expect(events).toEqual([{ sessionId: 9, questionId: 22, eventType: 'corpus_search', payload: { query: 'apologize', matches: 1, capped: false } }]);
  });

  it('answers 404 for an unknown attempt', async () => {
    await expect(student({ missing: true }).service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    ['another student\u2019s attempt', { session: { studentId: 6 } }],
    ['an assessment', { session: { exam: { id: 4, kind: 'assessment', createdBy: 1, aiSettings: null } } }],
    ['an attempt that is not in progress', { session: { status: 'submitted' } }],
    ['a question from another set', { question: null }],
    ['a Chinese writing question', { question: { type: 'chinese_writing' } }],
    ['a choice question', { question: { type: 'multiple_choice' } }],
    ['a legacy EFL toolkit session', { session: { aiSettingsSnapshot: { policy: 'efl-v2' } } }],
    ['the pre-test activity', { preTest: true }],
    ['a set with the corpus switched off', { session: { aiSettingsSnapshot: { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', corpusEnabled: false } } }],
    ['owners with no document', { documents: 0 }],
  ])('refuses %s with 403 and logs nothing', async (_name, over) => {
    const { service, db, events } = student(over);
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('answers 400 for an invalid query and logs nothing', async () => {
    const { service, events } = student();
    await expect(service.studentSearch(9, 5, 22, 'sorry 4 u')).rejects.toBeInstanceOf(BadRequestException);
    expect(events).toEqual([]);
  });

  it('still returns the result when the log cannot be written', async () => {
    const { service, db } = student();
    db.writingEvent.create.mockRejectedValue(new Error('db down'));
    expect((await service.studentSearch(9, 5, 22, 'apologize')).total).toBe(1);
  });
});
