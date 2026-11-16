import { resultDateWhere } from './result-date.util';

describe('result date filter', () => {
  it('uses Taiwan midnight boundaries with an exclusive end', () => {
    const where: any = resultDateWhere('2026-11-15');
    expect(where.OR[0].submittedAt).toEqual({
      gte: new Date('2026-11-14T16:00:00Z'), lt: new Date('2026-11-15T16:00:00Z'),
    });
    expect(where.OR[1]).toEqual({ submittedAt: null, startedAt: where.OR[0].submittedAt });
    expect(where.OR[2].exam.startTime).toEqual(where.OR[0].submittedAt);
  });

  it('clears the filter and rejects invalid calendar dates', () => {
    expect(resultDateWhere('')).toEqual({});
    for (const date of ['2026-02-30', '2026-13-01', '11/15/2026', '2026-11-15Z']) {
      expect(() => resultDateWhere(date)).toThrow();
    }
  });
});
