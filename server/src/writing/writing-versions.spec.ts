import { writingVersions } from './writing-versions';

describe('writing version history', () => {
  it('paginates equal timestamps across sources without losing or repeating versions', async () => {
    const at = new Date('2026-11-19T01:00:00Z');
    const rows = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, capturedAt: at, createdAt: at, snapshotType: 'saved', content: `snapshot ${i}`, inputContent: `draft ${i}`, feedback: 'Feedback', aiResponse: 'Feedback', model: 'fixture', status: 'succeeded' }));
    const source = (field: string) => ({ findMany: jest.fn(async ({ where, take }: any) => rows.filter(row => !where.OR || where.OR.some((condition: any) => condition[field]?.lt ? row[field].getTime() < condition[field].lt.getTime() : condition[field] instanceof Date && row[field].getTime() === condition[field].getTime() && (!condition.id || row.id < condition.id.lt))).sort((a, b) => b.id - a.id).slice(0, take)) });
    const db: any = { answer: { findUnique: jest.fn().mockResolvedValue({ content: 'Current', aiScore: null, aiFeedback: null, aiModel: null }) }, writingSnapshot: source('capturedAt'), aiRevisionAttempt: source('createdAt'), aiUsageLog: source('createdAt') };
    const first = await writingVersions(db, { id: 1, role: 'admin' }, 1, 2);
    const second = await writingVersions(db, { id: 1, role: 'admin' }, 1, 2, first.nextCursor!);
    expect(first.items).toHaveLength(50); expect(second.items).toHaveLength(22); expect(second.nextCursor).toBeNull();
    expect(new Set([...first.items, ...second.items].map(row => row.key)).size).toBe(72);
    expect(first.current.at).toBeNull();
    expect([...first.items, ...second.items].filter(row => row.source === 'score').every(row => row.score === null)).toBe(true);
    expect(db.aiRevisionAttempt.findMany.mock.calls[0][0].select).not.toHaveProperty('promptSnapshot');
  });
  it('rejects invalid cursors and checks class scope before reading drafts', async () => {
    const db: any = { teacherClass: { findMany: jest.fn().mockResolvedValue([{ classId: 1 }]) }, examSession: { findFirst: jest.fn().mockResolvedValue(null) }, answer: { findUnique: jest.fn() } };
    await expect(writingVersions(db, { id: 2, role: 'teacher' }, 10, 20)).rejects.toMatchObject({ status: 403 });
    expect(db.answer.findUnique).not.toHaveBeenCalled();
    await expect(writingVersions(db, { id: 1, role: 'admin' }, 1, 2, 'bad-cursor')).rejects.toMatchObject({ status: 400 });
  });
  it('only exposes historical score metadata on server-recorded versions', async () => {
    const rows = [{ id: 1, capturedAt: new Date(), snapshotType: 'server:score', content: 'Saved', serverRecorded: true, recordedScore: '82.50', recordedFeedback: 'Saved feedback', recordedModel: 'test-model' }, { id: 2, capturedAt: new Date(), snapshotType: 'server:score', content: 'Reported', serverRecorded: false, recordedScore: '99', recordedFeedback: 'Untrusted', recordedModel: 'untrusted' }];
    const db: any = { answer: { findUnique: jest.fn().mockResolvedValue({ content: 'Current', aiScore: null }) }, writingSnapshot: { findMany: jest.fn().mockResolvedValue(rows) }, aiRevisionAttempt: { findMany: jest.fn().mockResolvedValue([]) }, aiUsageLog: { findMany: jest.fn().mockResolvedValue([]) } };
    const result = await writingVersions(db, { id: 1, role: 'admin' }, 1, 2);
    expect(result.items.find(row => row.key === 'snapshot:1')).toMatchObject({ source: 'server:score', score: 82.5, feedback: 'Saved feedback', model: 'test-model' });
    expect(result.items.find(row => row.key === 'snapshot:2')).toMatchObject({ source: 'snapshot:server:score', score: null, feedback: null, model: null });
  });
});
