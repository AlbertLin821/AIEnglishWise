import { describe, expect, it } from 'vitest';
import { clearRejectedSession } from './rejectedSession';

function storage() {
  const rows = new Map([['token', 'staff-current'], ['teacher', '{}'], ['studentToken', 'student-current'], ['student', '{}']]);
  return { getItem: (key: string) => rows.get(key) ?? null, removeItem: (key: string) => { rows.delete(key); } };
}

describe('rejected credentials in independent sessions', () => {
  it('ignores a late 401 from an earlier login', () => {
    const current = storage();
    expect(clearRejectedSession('student-old', current)).toBeNull();
    expect(current.getItem('studentToken')).toBe('student-current');
    expect(current.getItem('token')).toBe('staff-current');
  });
  it('expires only the student whose credential was rejected', () => {
    const current = storage();
    expect(clearRejectedSession('student-current', current)).toBe('student');
    expect(current.getItem('student')).toBeNull();
    expect(current.getItem('token')).toBe('staff-current');
  });
  it('expires only the staff credential and retains the student login', () => {
    const current = storage();
    expect(clearRejectedSession('staff-current', current)).toBe('teacher');
    expect(current.getItem('teacher')).toBeNull();
    expect(current.getItem('studentToken')).toBe('student-current');
  });
});
