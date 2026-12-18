import { BadRequestException, NotFoundException } from '@nestjs/common';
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
