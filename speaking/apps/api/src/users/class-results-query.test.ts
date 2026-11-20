import { describe, expect, it } from 'vitest';
import { classResultsQuery, classResultsWhere } from './class-results-query.js';

describe('class result filters', () => {
  it('rejects invalid calendar dates, unknown parameters and reversed dates', () => {
    for (const value of [{ from: '2026-02-30' }, { from: '2026-13-01' }, { role: 'ADMIN' }]) expect(classResultsQuery.safeParse(value).success).toBe(false);
    expect(() => classResultsWhere({}, { page: 0, from: '2026-11-20', to: '2026-11-19' })).toThrow('From date');
  });
  it('intersects run filters with class scope and uses an exclusive Taipei end date', () => {
    const scope = { classId: 'class' };
    const where = classResultsWhere(scope, { page: 0, runId: 'run', from: '2026-11-19', to: '2026-11-19', mode: 'EXAM' });
    expect(where).toEqual({ AND: [scope, { mode: 'EXAM', OR: [{ sessionId: 'run' }, { id: 'run', sessionId: null }], startedAt: { gte: new Date('2026-11-18T16:00:00Z'), lt: new Date('2026-11-19T16:00:00Z') } }] });
  });
});
