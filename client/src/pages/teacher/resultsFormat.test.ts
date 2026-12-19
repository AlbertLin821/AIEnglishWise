import { describe, expect, it } from 'vitest';
import {
  clearReturnRow,
  readResultOrder,
  readReturnRow,
  rememberReturnRow,
  resultMoment,
  resultNeedsReview,
  resultNeighbours,
  resultStatus,
  saveResultOrder,
  staffDateTime,
  type ResultStop,
} from './resultsFormat';

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

describe('staffDateTime', () => {
  it('writes YYYY/MM/DD HH:mm in Taiwan time', () => {
    expect(staffDateTime('2026-12-18T10:00:00.000Z')).toBe('2026/12/18 18:00');
    expect(staffDateTime('2026-12-31T16:05:00.000Z')).toBe('2027/01/01 00:05');
  });

  it('gives an empty string when there is no valid time', () => {
    expect(staffDateTime(null)).toBe('');
    expect(staffDateTime('')).toBe('');
    expect(staffDateTime('not a date')).toBe('');
  });
});

describe('resultMoment', () => {
  it('prefers the submission, then the start, then the exam start', () => {
    const exam = { startTime: '2026-12-01T00:00:00.000Z' };
    expect(resultMoment({ submittedAt: '2026-12-18T10:00:00.000Z', startedAt: '2026-12-18T09:00:00.000Z', exam })).toBe('2026/12/18 18:00');
    expect(resultMoment({ submittedAt: null, startedAt: '2026-12-18T09:00:00.000Z', exam })).toBe('2026/12/18 17:00');
    expect(resultMoment({ exam })).toBe('2026/12/01 08:00');
    expect(resultMoment({})).toBe('');
  });
});

describe('resultStatus', () => {
  it('puts what waits for the teacher before everything else', () => {
    expect(resultStatus({ status: 'graded', exam: { kind: 'practice' }, eflTrails: [{}] }).kind).toBe('practiceReview');
    expect(resultStatus({ status: 'graded', answers: [{ aiModel: 'efl-v2:review' }] }).kind).toBe('review');
    expect(resultStatus({ status: 'graded', answers: [{ aiModel: 'efl-v2:retest' }] }).kind).toBe('retest');
    expect(resultStatus({ status: 'graded', hasPendingReview: true })).toEqual({ kind: 'aiIncomplete', tone: 'warn' });
  });

  it('reads the flag, the queue and the plain states', () => {
    expect(resultStatus({ status: 'cancelled', resultFlag: 'absent' }).kind).toBe('cancelled');
    expect(resultStatus({ status: 'submitted', resultFlag: 'violation' })).toEqual({ kind: 'violation', tone: 'danger' });
    expect(resultStatus({ status: 'submitted', hasAiQueued: true }).kind).toBe('queued');
    expect(resultStatus({ status: 'submitted', hasAiGrading: true }).kind).toBe('grading');
    expect(resultStatus({ status: 'graded' })).toEqual({ kind: 'graded', tone: 'success' });
    expect(resultStatus({ status: 'submitted', answers: [{ aiScore: null }] }).kind).toBe('queued');
    expect(resultStatus({ status: 'in_progress' }).kind).toBe('inProgress');
    expect(resultStatus({ status: 'submitted', answers: [{ aiScore: 80 }] }).kind).toBe('pending');
  });

  it('marks the rows whose action reads 覆核', () => {
    expect(resultNeedsReview({ status: 'graded', hasPendingReview: true })).toBe(true);
    expect(resultNeedsReview({ status: 'graded', reviewStatus: 'open' })).toBe(true);
    expect(resultNeedsReview({ status: 'graded' })).toBe(false);
  });
});

describe('the list order for previous / next student', () => {
  const stops: ResultStop[] = [
    { session: 11, student: 1, exam: 8, name: 'A' },
    { session: 12, student: 2, exam: 8, name: 'B' },
    { session: 13, student: 3, exam: 8, name: 'C' },
  ];

  it('finds the neighbours of a session', () => {
    expect(resultNeighbours(stops, 12)).toMatchObject({ index: 1, total: 3, previous: stops[0], next: stops[2] });
    expect(resultNeighbours(stops, 11)).toMatchObject({ index: 0, previous: null, next: stops[1] });
    expect(resultNeighbours(stops, 13)).toMatchObject({ index: 2, previous: stops[1], next: null });
    expect(resultNeighbours(stops, 99)).toMatchObject({ index: -1, current: null, previous: null, next: null });
  });

  it('saves and reads the order, and drops what is not a stop', () => {
    const store = memoryStore();
    saveResultOrder(stops, store);
    expect(readResultOrder(store)).toEqual(stops);
    store.setItem('aew-results:order', JSON.stringify([stops[0], { session: 'x' }, null, { session: 5, student: 0, exam: 8, name: 'Z' }]));
    expect(readResultOrder(store)).toEqual([stops[0]]);
    store.setItem('aew-results:order', '{broken');
    expect(readResultOrder(store)).toEqual([]);
    expect(readResultOrder(null)).toEqual([]);
  });

  it('remembers the row to return to until it is cleared', () => {
    const store = memoryStore();
    expect(readReturnRow(store)).toBeNull();
    rememberReturnRow(41, store);
    expect(readReturnRow(store)).toBe('41');
    expect(readReturnRow(store)).toBe('41');
    clearReturnRow(store);
    expect(readReturnRow(store)).toBeNull();
    store.setItem('aew-results:return-row', '41; drop');
    expect(readReturnRow(store)).toBeNull();
  });
});
