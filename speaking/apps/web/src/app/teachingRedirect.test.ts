import { describe, expect, it } from 'vitest';

import { teachingRedirect } from './teachingRedirect';

describe('teachingRedirect (legacy class and account management lands on the roster)', () => {
  it('sends the legacy class editor /teaching?class=<id> to the roster', () => {
    expect(teachingRedirect('?class=abc')).toBe('/roster');
  });
  it('sends moved sections to the roster pages', () => {
    expect(teachingRedirect('?section=classes&class=abc')).toBe('/roster');
    expect(teachingRedirect('?section=students')).toBe('/roster');
    expect(teachingRedirect('?section=password-requests')).toBe('/roster');
    expect(teachingRedirect('?section=roles')).toBe('/roster/staff');
    expect(teachingRedirect('?section=accounts')).toBe('/roster/staff');
  });
  it('sends credits to the roster (class credits) or the staff tree (teacher credits)', () => {
    expect(teachingRedirect('?section=credits')).toBe('/roster');
    expect(teachingRedirect('?section=credits&tab=staff')).toBe('/roster/staff');
    expect(teachingRedirect('?section=credits&teacher=t1')).toBe('/roster/staff');
  });
  it('keeps sections that still live on the teaching page, class filters included', () => {
    expect(teachingRedirect('')).toBeUndefined();
    expect(teachingRedirect('?section=results&class=abc')).toBeUndefined();
    expect(teachingRedirect('?section=publications&class=abc&examId=e1')).toBeUndefined();
    expect(teachingRedirect('?section=exams')).toBeUndefined();
  });
});
