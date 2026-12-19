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
    expect(teachingRedirect('?section=roles')).toBe('/roster');
    expect(teachingRedirect('?section=accounts')).toBe('/roster');
  });
  it('sends both teacher and class credit links directly to the roster', () => {
    expect(teachingRedirect('?section=credits')).toBe('/roster');
    expect(teachingRedirect('?section=credits&tab=staff')).toBe('/roster');
    expect(teachingRedirect('?section=credits&teacher=t1')).toBe('/roster');
  });
  it('keeps sections that still live on the teaching page, class filters included', () => {
    expect(teachingRedirect('')).toBeUndefined();
    expect(teachingRedirect('?section=results&class=abc')).toBeUndefined();
    expect(teachingRedirect('?section=publications&class=abc&examId=e1')).toBeUndefined();
    expect(teachingRedirect('?section=exams')).toBeUndefined();
  });
});
