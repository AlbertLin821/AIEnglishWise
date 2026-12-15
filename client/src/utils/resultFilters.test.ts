import { describe, expect, it } from 'vitest';
import { readResultFilters, resultFilterParams } from './resultFilters';

const owner = 'teacher-results-filter:7';
const storage = {
  getItem(key: string) {
    if (key === 'teacher') return JSON.stringify({ id: 7, role: 'teacher' });
    if (key === owner) return 'classId=3&examId=19&date=2026-03-20';
    return null;
  },
};
const parse = (link: string, state: Parameters<typeof readResultFilters>[1] = null) =>
  readResultFilters(new URLSearchParams(link), state, storage);

describe('teacher results links', () => {
  it.each([
    ['history=current&examIds=4&examId=4', 'examId=4'],
    ['classId=6&examId=4', 'classId=6&examId=4'],
    ['classId=6', 'classId=6'],
    ['classIds=6,6&examIds=4,4&examId=9', 'classId=6&examId=4'],
    ['examIds=4,1,4&classIds=6,7&examId=9', 'classIds=6,7&examIds=4,1'],
    ['classIds=&examIds=', ''],
    ['classId=1&examId=2&history=all&attemptNo=3&date=2026-01-02', 'classId=1&examId=2&history=all&attemptNo=3&date=2026-01-02'],
    ['classIds=4,0,-3,1.1,123456789012345&examId=no&history=invalid&attemptNo=1001', 'classId=4'],
  ])('canonicalizes %s without inheriting other saved filters', (link, expected) => {
    const { filters } = parse(link);
    expect(resultFilterParams(filters).toString()).toBe(new URLSearchParams(expected).toString());
  });

  it('accepts old search links without copying a name, student number or row into new links', () => {
    const old = parse('classId=3&student=Lin+S0028&row=12');
    expect(old).toMatchObject({ search: 'Lin S0028', row: '12' });
    expect(resultFilterParams(old.filters).toString()).toBe('classId=3');
    const back = parse('classId=3', { owner, search: old.search, row: '12' });
    expect(back).toEqual(old);
    const other = parse('classId=3', { owner: 'teacher-results-filter:8', search: old.search, row: '12' });
    expect(other).toMatchObject({ search: '', row: null });
  });

  it('uses saved selections only on a fresh visit by the same teacher', () => {
    const entry = parse('');
    expect(entry.owner).toBe(owner);
    expect(entry.filters).toMatchObject({ classIds: [3], examIds: [19], date: '2026-03-20' });
    expect(parse('', { owner }).filters).toMatchObject({ classIds: [], examIds: [], date: '' });
    const other = readResultFilters(new URLSearchParams(), null, {
      getItem: key => key === 'teacher' ? '{"id":8}' : storage.getItem(key),
    });
    expect(other.filters).toMatchObject({ classIds: [], examIds: [], date: '' });
  });

  it('keeps explicit deep links usable if storage is blocked', () => {
    const entry = readResultFilters(new URLSearchParams('examId=4'), null, {
      getItem() { throw Error('Unavailable'); },
    });
    expect(entry).toMatchObject({ owner: null, filters: { examIds: [4] } });
  });
});
