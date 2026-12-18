import { corpusAvailable, corpusOwnerIds } from './corpus-access';

const db = (teacherIds: number[], documents: number) => ({
  teacherClass: { findMany: jest.fn(async () => teacherIds.map((teacherId) => ({ teacherId }))) },
  corpusDocument: { count: jest.fn(async () => documents) },
}) as any;
const session = (over: any = {}) => ({ classId: 3, aiSettingsSnapshot: null, exam: { kind: 'practice', createdBy: 1, aiSettings: null }, ...over });

describe('corpusOwnerIds', () => {
  it('joins the class teachers with the set\u2019s creator, without repeats', async () => {
    const store = db([7, 8, 1], 0);
    expect((await corpusOwnerIds(store, session())).sort()).toEqual([1, 7, 8]);
    expect(store.teacherClass.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { classId: 3 } }));
  });
  it('falls back to the creator when the attempt has no class or the class has no teacher', async () => {
    const noClass = db([7], 0);
    expect(await corpusOwnerIds(noClass, session({ classId: null }))).toEqual([1]);
    expect(noClass.teacherClass.findMany).not.toHaveBeenCalled();
    expect(await corpusOwnerIds(db([], 0), session())).toEqual([1]);
  });
});

describe('corpusAvailable', () => {
  it('is true for a practice set whose owners have at least one document', async () => {
    const store = db([7], 2);
    expect(await corpusAvailable(store, session())).toBe(true);
    expect(store.corpusDocument.count).toHaveBeenCalledWith({ where: { teacherId: { in: [7, 1] } } });
  });
  it('is false for an assessment, without asking the database', async () => {
    const store = db([7], 2);
    expect(await corpusAvailable(store, session({ exam: { kind: 'assessment', createdBy: 1, aiSettings: null } }))).toBe(false);
    expect(store.corpusDocument.count).not.toHaveBeenCalled();
  });
  it('is false when no owner has a document', async () => {
    expect(await corpusAvailable(db([7], 0), session())).toBe(false);
  });
  it('follows the switch frozen in the attempt, not the live set', async () => {
    const off = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', corpusEnabled: false };
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: off }))).toBe(false);
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: null, exam: { kind: 'practice', createdBy: 1, aiSettings: off } }))).toBe(false);
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: { ...off, corpusEnabled: true }, exam: { kind: 'practice', createdBy: 1, aiSettings: off } }))).toBe(true);
  });
});
