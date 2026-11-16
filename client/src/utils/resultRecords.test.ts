import { describe, expect, it } from 'vitest';
import { resultDate, rubricValues, selectResultSessions } from './resultRecords';

describe('result records', () => {
  it('opens only the selected activity/session and preserves unfiltered access', () => {
    const rows = [{ id: 1, examId: 12 }, { id: 2, examId: 13 }];
    expect(selectResultSessions(rows, '12', '1')).toEqual([rows[0]]);
    expect(selectResultSessions(rows, '12', '2')).toEqual([]);
    expect(selectResultSessions(rows, null, null)).toEqual(rows);
  });
  it('retains zero and legacy dimensions without fabricating missing scores', () => {
    expect(rubricValues({ taskCompletion: 0, organization: 3, LR: '4', languageUse: 2.5 })).toEqual([0, 3, 4, 2.5]);
    expect(rubricValues({ taskCompletion: null, lexicalResource: 'bad' })).toEqual([null, null, null, null]);
  });
  it('shows Taiwan submission dates, then start dates, then scheduled dates', () => {
    expect(resultDate({ submittedAt: '2026-11-14T16:00:00Z', startedAt: '2026-11-14T15:00:00Z' })).toBe('2026-11-15');
    expect(resultDate({ startedAt: '2026-11-15T15:59:59Z' })).toBe('2026-11-15');
    expect(resultDate({ exam: { startTime: '2026-11-15T16:00:00Z' } })).toBe('2026-11-16');
  });
});
