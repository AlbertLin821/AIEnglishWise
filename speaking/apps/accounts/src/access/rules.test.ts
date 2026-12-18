import { describe, expect, it } from 'vitest';

import {
  canManageClass,
  canSeeSchool,
  classPlatforms,
  historyPlatforms,
  missingTeacherPlatforms,
  platformAccess,
} from './rules.js';

const school = { speakingDefault: true, writingDefault: false };

describe('classPlatforms', () => {
  it('falls back to the school default when override is null', () => {
    expect(classPlatforms({ speakingOverride: null, writingOverride: null }, school)).toEqual(['speaking']);
  });
  it('lets override false beat default true', () => {
    expect(classPlatforms({ speakingOverride: false, writingOverride: null }, school)).toEqual([]);
  });
  it('lets override true beat default false', () => {
    expect(classPlatforms({ speakingOverride: null, writingOverride: true }, school)).toEqual(['speaking', 'writing']);
  });
});

describe('platformAccess', () => {
  const student = { role: 'STUDENT' as const, speakingEnabled: false, writingEnabled: false };
  it('unions active classes (speaking-only + both)', () => {
    expect(platformAccess(student, [{ platforms: ['speaking'] }, { platforms: ['speaking', 'writing'] }])).toEqual([
      'speaking',
      'writing',
    ]);
  });
  it('is empty for a student with no active class', () => {
    expect(platformAccess(student, [])).toEqual([]);
  });
  it('uses flags for staff and ignores classes', () => {
    const teacher = { role: 'TEACHER' as const, speakingEnabled: false, writingEnabled: true };
    expect(platformAccess(teacher, [{ platforms: ['speaking'] }])).toEqual(['writing']);
  });
  it('returns nothing for a disabled identity', () => {
    const t = { role: 'TEACHER' as const, speakingEnabled: true, writingEnabled: true, disabledAt: new Date() };
    expect(platformAccess(t, [])).toEqual([]);
  });
});

describe('historyPlatforms', () => {
  const student = { role: 'STUDENT' as const, speakingEnabled: false, writingEnabled: false };
  it('returns writing once the only writing class closed it (the student has a writing link)', () => {
    const active = [{ platforms: ['speaking' as const] }];
    expect(historyPlatforms(student, active, ['speaking', 'writing'])).toEqual(['writing']);
  });
  it('ignores what a class runs today when the student never had that platform (no link)', () => {
    expect(historyPlatforms(student, [], ['speaking'])).toEqual(['speaking']);
    expect(historyPlatforms(student, [], [])).toEqual([]);
  });
  it('is empty for a disabled student and for staff', () => {
    const disabled = { ...student, disabledAt: new Date() };
    expect(historyPlatforms(disabled, [], ['writing'])).toEqual([]);
    const teacher = { role: 'TEACHER' as const, speakingEnabled: true, writingEnabled: false };
    expect(historyPlatforms(teacher, [], ['writing'])).toEqual([]);
  });
});

describe('missingTeacherPlatforms', () => {
  it('lists platforms the teacher lacks', () => {
    expect(
      missingTeacherPlatforms({ speakingEnabled: false, writingEnabled: true }, ['speaking', 'writing']),
    ).toEqual(['speaking']);
  });
  it('is empty when assignable', () => {
    expect(missingTeacherPlatforms({ speakingEnabled: true, writingEnabled: true }, ['writing'])).toEqual([]);
  });
});

describe('canManageClass / canSeeSchool', () => {
  it('admin manages any class', () => {
    expect(canManageClass({ id: 'a', role: 'ADMIN' }, { teacherIds: [] })).toBe(true);
  });
  it('teacher cannot manage a class they do not teach', () => {
    expect(canManageClass({ id: 't1', role: 'TEACHER' }, { teacherIds: ['t2'] })).toBe(false);
    expect(canManageClass({ id: 't1', role: 'TEACHER' }, { teacherIds: ['t1', 't2'] })).toBe(true);
  });
  it('students never manage or see schools', () => {
    expect(canManageClass({ id: 's', role: 'STUDENT' }, { teacherIds: ['s'] })).toBe(false);
    expect(canSeeSchool({ id: 's', role: 'STUDENT' }, ['s'])).toBe(false);
  });
  it('school visibility: admin always, teacher only if member', () => {
    expect(canSeeSchool({ id: 'a', role: 'ADMIN' }, [])).toBe(true);
    expect(canSeeSchool({ id: 't1', role: 'TEACHER' }, ['t1'])).toBe(true);
    expect(canSeeSchool({ id: 't1', role: 'TEACHER' }, ['t2'])).toBe(false);
  });
});
