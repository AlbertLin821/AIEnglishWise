import { describe, expect, it } from 'vitest';
import { formatStaffDateTime, formatWaitMinutes, matchesTerm } from './monitorFormat';

describe('formatStaffDateTime', () => {
  it('writes YYYY/MM/DD HH:mm with leading zeros and a 24 hour clock', () => {
    expect(formatStaffDateTime(new Date(2026, 0, 5, 9, 7, 59))).toBe('2026/01/05 09:07');
    expect(formatStaffDateTime(new Date(2026, 11, 18, 18, 58, 54))).toBe('2026/12/18 18:58');
  });

  it('returns an empty string for a missing or invalid date', () => {
    expect(formatStaffDateTime(null)).toBe('');
    expect(formatStaffDateTime(undefined)).toBe('');
    expect(formatStaffDateTime('')).toBe('');
    expect(formatStaffDateTime('not a date')).toBe('');
  });
});

describe('formatWaitMinutes', () => {
  it('rounds up to whole minutes and never shows less than one', () => {
    expect(formatWaitMinutes(1, '約 {{minutes}} 分鐘')).toBe('約 1 分鐘');
    expect(formatWaitMinutes(61, '約 {{minutes}} 分鐘')).toBe('約 2 分鐘');
    expect(formatWaitMinutes(0, 'About {{minutes}} min')).toBe('About 1 min');
  });

  it('is empty when there is no estimate', () => {
    expect(formatWaitMinutes(null, '約 {{minutes}} 分鐘')).toBe('');
    expect(formatWaitMinutes(undefined, '約 {{minutes}} 分鐘')).toBe('');
  });
});

describe('matchesTerm', () => {
  it('matches any part, ignoring case and surrounding spaces', () => {
    expect(matchesTerm('  demo ', ['Student 01', 'DEMOT-01', null])).toBe(true);
    expect(matchesTerm('unit 3', ['Student 01', 'Unit 3 Opinion Essay'])).toBe(true);
    expect(matchesTerm('zzz', ['Student 01', 'Unit 3 Opinion Essay'])).toBe(false);
  });

  it('matches everything when the term is empty', () => {
    expect(matchesTerm('', [])).toBe(true);
    expect(matchesTerm('   ', ['anything'])).toBe(true);
  });
});
