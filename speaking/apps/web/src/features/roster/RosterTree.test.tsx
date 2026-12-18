import { beforeAll, describe, expect, it } from 'vitest';

import { ClassDetailView } from './ClassDetailView';
import type { ClassDetail, TreeSchool } from './roster-api';
import { RosterTree, menuActions, resolveMove, teacherMatch } from './RosterTree';
import { ready, render } from './testkit';

beforeAll(() => ready);

const lin = { id: 't-lin', name: '林', account: 'lin@example.test' };
const schools: TreeSchool[] = [
  {
    id: 's1', name: '高雄高中', code: 'KS', speakingDefault: true, writingDefault: true,
    teacherCount: 1, classCount: 2, studentCount: 2, unassignedClasses: [{ id: 'c9', name: '孤兒班', platforms: ['speaking'], studentCount: 0 }],
    teachers: [{ ...lin, classes: [{ id: 'c1', name: '一年一班', platforms: ['speaking', 'writing'], studentCount: 2 }] }],
  },
  {
    id: 's2', name: '台南國中', code: 'TN', speakingDefault: true, writingDefault: false,
    teacherCount: 1, classCount: 1, studentCount: 3, unassignedClasses: [],
    teachers: [{ ...lin, classes: [{ id: 'c2', name: '二年三班', platforms: ['speaking'], studentCount: 3 }] }],
  },
];
const noop = () => undefined;

describe('RosterTree', () => {
  it('lists teacher 林 under both schools with the right class each', () => {
    const html = render(<RosterTree schools={schools} selectedKey={null} canManage={false} onSelect={noop} />);
    const [first, second] = html.split('data-node="school:').slice(1);
    expect(first).toContain('林');
    expect(first).toContain('一年一班');
    expect(first).not.toContain('二年三班');
    expect(second).toContain('林');
    expect(second).toContain('二年三班');
    expect(second).not.toContain('一年一班');
    expect(html).toContain('role="tree"');
    expect(html).toContain('aria-expanded="true"');
  });

  it('groups classes without a teacher under 尚未指派老師 in the right school', () => {
    const html = render(<RosterTree schools={schools} selectedKey={null} canManage onSelect={noop} />);
    const [first, second] = html.split('data-node="school:').slice(1);
    expect(first).toContain('尚未指派老師');
    expect(first).toContain('孤兒班');
    expect(second).not.toContain('尚未指派老師');
  });

  it('shows no add school button and no drag hint above the tree', () => {
    const html = render(<RosterTree schools={schools} selectedKey={null} canManage onSelect={noop} onMove={noop} onAction={noop} />);
    expect(html).not.toContain('新增學校');
    expect(html).not.toContain('拖曳');
  });

  it('makes classes and teachers draggable only when moving is enabled', () => {
    const base = { schools, selectedKey: null, canManage: true, onSelect: noop };
    expect(render(<RosterTree {...base} />)).not.toContain('draggable="true"');
    const html = render(<RosterTree {...base} onMove={noop} />);
    expect(html).toMatch(/data-node="teacher:s1:t-lin"[^>]*>\s*<div[^>]*draggable="true"/);
    expect(html).toMatch(/data-node="class:s1:t-lin:c1"[^>]*>\s*<div[^>]*draggable="true"/);
    expect(html).not.toMatch(/data-node="school:s1"[^>]*>\s*<div[^>]*draggable="true"/);
  });
});

describe('menuActions', () => {
  const kinds = (key: string, canManage: boolean) => menuActions(schools, key, canManage).map((a) => a.kind);

  it('an admin adds a class or a teacher to a school, or deletes it', () => {
    expect(kinds('school:s1', true)).toEqual(['addClass', 'addTeacher', 'deleteSchool']);
  });

  it('an admin adds a class under a teacher, led by that teacher, or removes the teacher', () => {
    expect(menuActions(schools, 'teacher:s1:t-lin', true)).toMatchObject([
      { kind: 'addClass', school: { id: 's1' }, teacher: { id: 't-lin' } },
      { kind: 'removeTeacher', school: { id: 's1' }, teacher: { id: 't-lin' } },
    ]);
  });

  it('a teacher only adds classes', () => {
    expect(kinds('school:s1', false)).toEqual(['addClass']);
    expect(kinds('teacher:s1:t-lin', false)).toEqual(['addClass']);
  });

  it('a class adds a student or is deleted, also when it has no teacher', () => {
    expect(menuActions(schools, 'class:s1:t-lin:c1', true)).toMatchObject([
      { kind: 'addStudent', cls: { id: 'c1' }, key: 'class:s1:t-lin:c1' },
      { kind: 'deleteClass', cls: { id: 'c1' } },
    ]);
    expect(kinds('class:s1:unassigned:c9', true)).toEqual(['addStudent', 'deleteClass']);
    expect(kinds('class:s1:t-lin:missing', true)).toEqual([]);
  });

  it('the unassigned group has no menu', () => {
    expect(kinds('unassigned:s1', true)).toEqual([]);
  });
});

describe('teacherMatch', () => {
  const dragged = schools[0]!.teachers[0]!;
  const namesake = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };

  it('treats the same account in the target school as the same person', () => {
    expect(teacherMatch(dragged, schools[1]!)).toEqual({ same: true, namesakes: [] });
  });

  it('treats a namesake with another account as a different person', () => {
    const target: TreeSchool = { ...schools[1]!, teachers: [namesake] };
    expect(teacherMatch(dragged, target)).toEqual({ same: false, namesakes: [namesake] });
  });

  it('shows the account next to namesakes in one school', () => {
    const both: TreeSchool[] = [{ ...schools[1]!, teachers: [...schools[1]!.teachers, namesake] }];
    const html = render(<RosterTree schools={both} selectedKey={null} canManage={false} onSelect={() => {}} />);
    expect(html).toContain('lin2@example.test');
  });
});

describe('resolveMove', () => {
  const other = { id: 't-wang', name: '王', account: 'wang@example.test', classes: [] };
  const withWang: TreeSchool[] = [{ ...schools[0]!, teachers: [...schools[0]!.teachers, other] }, schools[1]!];

  it('a class dropped on another teacher in the same school adds a co-teacher', () => {
    expect(resolveMove(withWang, 'class:s1:t-lin:c1', 'teacher:s1:t-wang')).toMatchObject({ kind: 'class', teacher: { id: 't-wang' }, unassigned: false, to: { id: 's1' } });
  });

  it('a class without a teacher dropped on a teacher is marked so that teacher becomes lead', () => {
    expect(resolveMove(withWang, 'class:s1:unassigned:c9', 'teacher:s1:t-wang')).toMatchObject({ unassigned: true });
  });

  it('a class dropped on another school or a teacher there moves schools', () => {
    expect(resolveMove(schools, 'class:s1:t-lin:c1', 'school:s2')).toMatchObject({ kind: 'class', from: { id: 's1' }, to: { id: 's2' }, teacher: null });
    expect(resolveMove(schools, 'class:s1:t-lin:c1', 'teacher:s2:t-lin')).toMatchObject({ to: { id: 's2' }, teacher: { id: 't-lin' } });
  });

  it('a teacher dropped on another school moves with their classes', () => {
    expect(resolveMove(schools, 'teacher:s1:t-lin', 'school:s2')).toMatchObject({ kind: 'teacher', from: { id: 's1' }, to: { id: 's2' } });
  });

  it('ignores drops that change nothing', () => {
    expect(resolveMove(schools, 'class:s1:t-lin:c1', 'school:s1')).toBeNull();
    expect(resolveMove(schools, 'class:s1:t-lin:c1', 'teacher:s1:t-lin')).toBeNull();
    expect(resolveMove(schools, 'teacher:s1:t-lin', 'school:s1')).toBeNull();
    expect(resolveMove(schools, 'teacher:s1:t-lin', 'teacher:s2:t-lin')).toBeNull();
    expect(resolveMove(schools, 'school:s1', 'school:s2')).toBeNull();
  });
});

const detail: ClassDetail = {
  id: 'c1', name: '一年一班', schoolId: 's1', platforms: ['speaking', 'writing'],
  speakingOverride: null, writingOverride: null, speakingLocalId: null, writingLocalId: null,
  teachers: [{ id: 't-lin', name: '林', lead: true }],
  students: [{ id: 'u1', account: 'KS-1301', name: '王小明', platforms: ['speaking', 'writing'] }],
};

describe('ClassDetailView', () => {
  it('shows read-only platform chips to a teacher', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} requests={[]} />);
    expect(html).toContain('data-chip="speaking"');
    expect(html).toContain('data-chip="writing"');
    expect(html).not.toContain('data-platform=');
    expect(html).toContain('KS-1301');
    expect(html).toContain('匯入學生名單');
  });

  it('lets a teacher add a co-teacher when the action is provided', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} requests={[]} actions={{ addTeacher: noop }} />);
    expect(html).toContain('加入協同老師');
  });

  it('lets an admin edit the platforms', () => {
    const html = render(<ClassDetailView detail={{ ...detail, platforms: ['speaking'], writingOverride: false }} admin requests={[]} />);
    expect(html).toMatch(/data-platform="speaking" data-state="on"/);
    expect(html).toMatch(/data-platform="writing" data-state="off"/);
    expect(html).not.toContain('未設定');
    expect(html).toContain('關閉');
  });

  it('shows an empty student state', () => {
    const html = render(<ClassDetailView detail={{ ...detail, students: [] }} admin={false} requests={[]} />);
    expect(html).toContain('這個班級還沒有學生');
  });
});
