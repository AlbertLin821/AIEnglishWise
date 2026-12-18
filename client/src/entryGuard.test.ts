import { describe, expect, it } from 'vitest';
import { signInDetour } from './entryGuard';

const storage = (items: Record<string, string>) => ({ getItem: (key: string) => items[key] ?? null });

describe('signInDetour', () => {
  it('sends a staff page without a staff session to sign in and keeps the page', () => {
    expect(signInDetour('/teacher/results', '?classId=3', storage({})))
      .toBe('/speaking/login?platform=writing&next=%2Fteacher%2Fresults%3FclassId%3D3');
  });

  it('sends a student page without a student session to sign in and keeps the page', () => {
    expect(signInDetour('/student/practice/9/intro', '', storage({ token: 'staff' })))
      .toBe('/speaking/login?platform=writing&next=%2Fstudent%2Fpractice%2F9%2Fintro');
  });

  it('opens the page when the matching session is there', () => {
    expect(signInDetour('/teacher/results', '', storage({ token: 'staff' }))).toBeNull();
    expect(signInDetour('/student/exams', '', storage({ studentToken: 'student' }))).toBeNull();
  });

  it('leaves sign-in and password recovery pages alone', () => {
    for (const path of ['/student/login', '/student/forgot-password', '/teacher/login', '/teacher/forgot-password', '/teacher/reset-password']) {
      expect(signInDetour(path, '', storage({}))).toBeNull();
    }
  });

  it('leaves pages outside the student and staff areas alone', () => {
    for (const path of ['/', '/login', '/writing/login', '/outcomes/index.html']) {
      expect(signInDetour(path, '', storage({}))).toBeNull();
    }
  });
});
