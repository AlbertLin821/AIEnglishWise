import { describe, expect, it } from 'vitest';

import {
  askAt, askState, cameFromSchool, classMenu, classesOf, filterClasses, findLead, leadByDefault, locate, settledHref, staffAt, visitState, withoutAsk, rosterHref, schoolMenu, searchRoster, teacherLabels, teacherMatch, teacherMenu,
  type FolderAction,
} from './folders';
import type { TreeSchool, TreeTeacher } from './roster-api';

const c1 = { id: 'c1', name: '一年一班', platforms: ['speaking' as const, 'writing' as const], studentCount: 2 };
const lin: TreeTeacher = { id: 't-lin', name: '林', account: 'lin@example.test', classes: [c1] };
const wang: TreeTeacher = { id: 't-wang', name: '王', account: 'wang@example.test', classes: [c1] };
const schools: TreeSchool[] = [
  {
    id: 's1', name: '高雄高中', code: 'KS', speakingDefault: true, writingDefault: true,
    teacherCount: 1, classCount: 2, studentCount: 2, unassignedClasses: [{ id: 'c9', name: '孤兒班', platforms: ['speaking'], studentCount: 0 }],
    teachers: [lin],
  },
  {
    id: 's2', name: '台南國中', code: 'TN', speakingDefault: true, writingDefault: false,
    teacherCount: 1, classCount: 1, studentCount: 3, unassignedClasses: [],
    teachers: [{ ...lin, classes: [{ id: 'c2', name: '二年三班', platforms: ['speaking'], studentCount: 3 }] }],
  },
];
const s1 = schools[0]!;
/** 高雄高中 with 林 and 王 both teaching 一年一班. */
const coTaught: TreeSchool = { ...s1, teachers: [lin, wang] };

describe('classesOf', () => {
  it('lists a co-taught class once, with both teachers', () => {
    const list = classesOf(coTaught);
    expect(list.map((c) => c.id)).toEqual(['c9', 'c1']);
    expect(list[1]!.teachers.map((x) => x.name)).toEqual(['林', '王']);
    expect(list[0]!.teachers).toEqual([]);
  });

  it('keeps the class name, platforms and student count', () => {
    expect(classesOf(s1)[1]).toEqual({ id: 'c1', name: '一年一班', studentCount: 2, platforms: ['speaking', 'writing'], teachers: [{ id: 't-lin', name: '林' }] });
  });

  it('copes with a school that has no unassigned list (a teacher’s view)', () => {
    const plain = { ...s1, unassignedClasses: undefined } as unknown as TreeSchool;
    expect(classesOf(plain).map((c) => c.id)).toEqual(['c1']);
  });
});

describe('teacherLabels', () => {
  it('adds the account only when two teachers in the school share a name', () => {
    const twin: TreeTeacher = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };
    expect(teacherLabels(s1.teachers)(lin)).toBe('林');
    expect(teacherLabels([lin, twin])(twin)).toBe('林（lin2@example.test）');
  });

  it('disambiguates names that differ only in case and prefers exact accounts over partial matches', () => {
    const first = { name: 'Anna', account: 'a@example.test' };
    const second = { name: 'ANNA', account: 'anna@example.test' };
    const teachers = [first, second];
    const label = teacherLabels(teachers, (name, account) => `${name} (${account})`);
    expect(label(first)).toBe('Anna (a@example.test)');
    expect(findLead(teachers, label, ' ann ')).toBe('many');
    expect(findLead(teachers, label, 'anna')).toBe('many');
    expect(findLead(teachers, label, 'A@EXAMPLE.TEST')).toBe(first);
    expect(findLead(teachers, label, label(second))).toBe(second);
    expect(findLead(teachers, label, 'new teacher')).toBeNull();
  });
});

describe('searchRoster', () => {
  it('returns every school and no classes for blank text', () => {
    expect(searchRoster(schools, '  ')).toEqual({ schools, classes: [] });
  });

  it('matches the school code whatever the case or padding', () => {
    expect(searchRoster(schools, ' ks ').schools.map((s) => s.id)).toEqual(['s1']);
  });

  it('matches the school name', () => {
    expect(searchRoster(schools, '台南').schools.map((s) => s.id)).toEqual(['s2']);
  });

  it('lists a matching class with its school', () => {
    const hit = searchRoster(schools, '三班');
    expect(hit.schools).toEqual([]);
    expect(hit.classes.map((x) => [x.school.id, x.cls.id])).toEqual([['s2', 'c2']]);
  });
});

describe('filterClasses', () => {
  it('matches the class name or a teacher name', () => {
    expect(filterClasses(classesOf(coTaught), '王').map((c) => c.id)).toEqual(['c1']);
    expect(filterClasses(classesOf(coTaught), '孤兒').map((c) => c.id)).toEqual(['c9']);
  });

  it('returns the same list for blank text', () => {
    const list = classesOf(coTaught);
    expect(filterClasses(list, ' ')).toBe(list);
  });

  it('filters classes using the account match when teacher names coincide', () => {
    const twin = { ...lin, id: 'twin', account: 'other@example.test', classes: [{ ...c1, id: 'other' }] };
    const classes = classesOf({ ...s1, teachers: [lin, twin] });
    expect(filterClasses(classes, 'other@', [twin]).map((item) => item.id)).toEqual(['other']);
  });
});

describe('menus', () => {
  const kinds = (list: FolderAction[]) => list.map((a) => a.kind);
  const cls = classesOf(s1)[1]!;

  it('a school: everyone adds classes, an admin also adds teachers and deletes it', () => {
    expect(kinds(schoolMenu(s1, true))).toEqual(['addClass', 'addTeacher', 'deleteSchool']);
    expect(kinds(schoolMenu(s1, false))).toEqual(['addClass']);
    expect(schoolMenu(s1, true)[0]).toMatchObject({ kind: 'addClass', school: { id: 's1' }, teacher: null });
  });

  it('a class: an admin also assigns a teacher and moves it', () => {
    expect(kinds(classMenu(s1, cls, true))).toEqual(['addStudent', 'assignTeacher', 'moveClass', 'deleteClass']);
    expect(kinds(classMenu(s1, cls, false))).toEqual(['addStudent', 'deleteClass']);
    expect(classMenu(s1, cls, true)[2]).toMatchObject({ kind: 'moveClass', school: { id: 's1' }, cls: { id: 'c1' } });
  });

  it('a teacher: only an admin gets a menu', () => {
    expect(kinds(teacherMenu(s1, lin, true))).toEqual(['addClass', 'moveTeacher', 'removeTeacher']);
    expect(kinds(teacherMenu(s1, lin, false))).toEqual([]);
    expect(teacherMenu(s1, lin, true)[0]).toMatchObject({ kind: 'addClass', teacher: { id: 't-lin' } });
  });
});

describe('teacherMatch', () => {
  const moved = s1.teachers[0]!;
  const namesake = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };

  it('treats the same account in the target school as the same person', () => {
    expect(teacherMatch(moved, schools[1]!)).toEqual({ same: true, namesakes: [] });
  });

  it('treats a namesake with another account as a different person', () => {
    const target: TreeSchool = { ...schools[1]!, teachers: [namesake] };
    expect(teacherMatch(moved, target)).toEqual({ same: false, namesakes: [namesake] });
  });
});

describe('rosterHref', () => {
  const from = new URLSearchParams('from=writing&school=s1&class=c1');

  it('points at the schools, a school or a class', () => {
    const none = new URLSearchParams();
    expect(rosterHref(none)).toBe('/roster');
    expect(rosterHref(none, 's1')).toBe('/roster?school=s1');
    expect(rosterHref(none, 's1', 'c1')).toBe('/roster?school=s1&class=c1');
  });

  it('keeps the other parameters and drops the level it leaves', () => {
    expect(rosterHref(from)).toBe('/roster?from=writing');
    expect(rosterHref(from, 's2')).toBe('/roster?from=writing&school=s2');
    expect(rosterHref(from, 's2', 'c2')).toBe('/roster?from=writing&school=s2&class=c2');
  });

  it('leaves the given parameters untouched', () => {
    rosterHref(from, 's2');
    expect(from.get('school')).toBe('s1');
  });

  it('leaves the account when returning to the school, preserving the host platform', () => {
    const member = new URLSearchParams('from=writing&school=s1&staff=t1');
    expect(rosterHref(member, 's1')).toBe('/roster?from=writing&school=s1');
    expect(rosterHref(member)).toBe('/roster?from=writing');
    expect(rosterHref(member, 's1', 'c1')).toBe('/roster?from=writing&school=s1&class=c1');
  });
});

describe('locate', () => {
  const at = (query: string, list = schools, admin = true) => locate(new URLSearchParams(query), list, admin);

  it('starts at the list of schools', () => {
    expect(at('')).toEqual({ school: null, classId: null, showRoot: true });
  });

  it('opens a school', () => {
    expect(at('school=s1')).toMatchObject({ school: { id: 's1' }, classId: null, showRoot: true });
  });

  it('opens a class only when it belongs to that school', () => {
    expect(at('school=s1&class=c1').classId).toBe('c1');
    expect(at('school=s1&class=c9').classId).toBe('c9');
    expect(at('school=s1&class=c2').classId).toBeNull();
  });

  it('falls back to the schools when the school is gone', () => {
    expect(at('school=gone&class=c1')).toEqual({ school: null, classId: null, showRoot: true });
  });

  it('takes a teacher with one school straight into it, with no way up', () => {
    expect(at('', [s1], false)).toMatchObject({ school: { id: 's1' }, classId: null, showRoot: false });
    expect(at('school=gone', [s1], false)).toMatchObject({ school: { id: 's1' }, showRoot: false });
  });

  it('keeps an admin with one school at the list of schools', () => {
    expect(at('', [s1], true)).toMatchObject({ school: null, showRoot: true });
  });

  it('ignores other parameters', () => {
    expect(at('from=writing&school=s2').school?.id).toBe('s2');
  });
});

describe('askAt', () => {
  it('hands a class ask to the class page, as the same object', () => {
    const ask = { level: 'class', kind: 'delete' } as const;
    expect(askAt(askState(ask), 'class')).toBe(ask);
  });

  it('keeps the lead of a new-class ask for the school page', () => {
    expect(askAt(askState({ level: 'school', kind: 'class', leadId: 't-lin' }), 'school')).toEqual({ level: 'school', kind: 'class', leadId: 't-lin' });
  });

  it('gives nothing to the other level', () => {
    expect(askAt(askState({ level: 'class', kind: 'delete' }), 'school')).toBeNull();
    expect(askAt(askState({ level: 'school', kind: 'teacher' }), 'class')).toBeNull();
  });

  it('ignores a history state that is not an ask', () => {
    for (const state of [null, undefined, 'text', 7, {}, { rosterAsk: null }, { rosterAsk: { level: 'class', kind: 'erase' } }, { rosterAsk: { level: 'school' } }]) {
      expect(askAt(state, 'class')).toBeNull();
      expect(askAt(state, 'school')).toBeNull();
    }
  });
});

describe('leadByDefault', () => {
  it('is on for a class with no teacher or no lead', () => {
    expect(leadByDefault([])).toBe(true);
    expect(leadByDefault([{ lead: false }])).toBe(true);
  });

  it('is off once the class has a lead', () => {
    expect(leadByDefault([{ lead: false }, { lead: true }])).toBe(false);
  });
});

describe('visitState', () => {
  it('carries nothing when there is nothing to carry', () => {
    expect(visitState()).toBeNull();
  });

  it('marks a class that was opened from its school page', () => {
    expect(cameFromSchool(visitState(undefined, true))).toBe(true);
    expect(cameFromSchool(visitState({ level: 'class', kind: 'delete' }))).toBe(false);
    for (const state of [null, undefined, 'text', {}, { rosterFromSchool: 'yes' }]) expect(cameFromSchool(state)).toBe(false);
  });

  it('carries an ask and the mark together', () => {
    const state = visitState({ level: 'class', kind: 'add-student' }, true);
    expect(askAt(state, 'class')).toEqual({ level: 'class', kind: 'add-student' });
    expect(cameFromSchool(state)).toBe(true);
  });
});

describe('withoutAsk', () => {
  it('drops the ask and keeps where the visit came from', () => {
    const left = withoutAsk(visitState({ level: 'class', kind: 'delete' }, true));
    expect(askAt(left, 'class')).toBeNull();
    expect(cameFromSchool(left)).toBe(true);
  });

  it('leaves nothing when the ask was all there was', () => {
    expect(withoutAsk(askState({ level: 'school', kind: 'teacher' }))).toBeNull();
  });
});

describe('settledHref', () => {
  const at = (query: string, admin = true, list = schools) => {
    const params = new URLSearchParams(query);
    return settledHref(params, locate(params, list, admin));
  };

  it('is nothing when the address already says where the viewer is', () => {
    expect(at('')).toBeNull();
    expect(at('school=s1')).toBeNull();
    expect(at('school=s1&class=c1')).toBeNull();
    expect(at('from=writing&school=s2')).toBeNull();
  });

  it('drops a school that is gone, keeping the other parameters', () => {
    expect(at('school=gone&class=c1')).toBe('/roster');
    expect(at('from=writing&school=gone')).toBe('/roster?from=writing');
  });

  it('drops a class that is gone or belongs to another school', () => {
    expect(at('school=s1&class=gone')).toBe('/roster?school=s1');
    expect(at('school=s1&class=c2')).toBe('/roster?school=s1');
    expect(at('class=c1')).toBe('/roster');
  });

  it('strips admin-only account ids on a teacher visit or a class URL, retaining the host and folder', () => {
    expect(at('from=writing&school=s1&staff=t1', false)).toBe('/roster?from=writing&school=s1');
    expect(at('school=s1&class=c1&staff=t1')).toBe('/roster?school=s1&class=c1');
    expect(at('staff=deleted')).toBe('/roster');
    const params = new URLSearchParams('from=writing&school=s1&staff=t1');
    expect(settledHref(params, locate(params, schools, true), 't1')).toBeNull();
  });

  it('leaves a teacher with one school alone when the address names no school', () => {
    expect(at('', false, [s1])).toBeNull();
    expect(at('school=gone', false, [s1])).toBe('/roster?school=s1');
  });
});

describe('staffAt', () => {
  it('only opens accounts under the school they belong to and still accepts direct admin links', () => {
    const teacher = { ...lin, role: 'TEACHER' as const, disabledAt: null, speakingEnabled: true, writingEnabled: true, speakingLocalId: null, writingLocalId: null };
    const admin = { ...teacher, id: 'a', role: 'ADMIN' as const };
    const tree = { admins: [admin], unassigned: [], schools: [{ id: 's2', name: '台南國中', teachers: [teacher] }] };
    expect(staffAt(tree, teacher.id, { ...s1, teachers: [] })).toBeUndefined();
    expect(staffAt(tree, teacher.id, schools[1])).toBe(teacher);
    expect(staffAt(tree, teacher.id)).toBe(teacher);
    expect(staffAt(tree, admin.id)).toBe(admin);
    expect(staffAt(tree, admin.id, schools[1])).toBeUndefined();
    expect(staffAt(tree, admin.id, { ...s1, teachers: [admin] })).toBe(admin);
  });
});

describe('teacherLabels with a format', () => {
  it('lets the caller write the name and account its own way', () => {
    const twin: TreeTeacher = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };
    const format = (name: string, account: string) => `${name} (${account})`;
    expect(teacherLabels([lin, twin], format)(twin)).toBe('林 (lin2@example.test)');
    expect(teacherLabels(s1.teachers, format)(lin)).toBe('林');
  });
});
