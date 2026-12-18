import { describe, expect, it } from 'vitest';

import { buildTree, type TreeSchoolRow } from './tree.js';

const lin = { id: 't-lin', name: '林', account: 'lin@example.test' };
const wang = { id: 't-wang', name: '王', account: 'wang@example.test' };
const chen = { id: 't-chen', name: '陳', account: 'chen@example.test' };

const cls = (id: string, teachers: { id: string; name: string }[], studentIds: string[], over: Partial<{ speakingOverride: boolean | null; writingOverride: boolean | null }> = {}) => ({
  id,
  name: `class-${id}`,
  speakingOverride: null,
  writingOverride: null,
  ...over,
  teachers: teachers.map((t, i) => ({ ...t, lead: i === 0 })),
  studentIds,
});

const rows: TreeSchoolRow[] = [
  {
    id: 'A',
    name: 'School A',
    code: 'AA',
    speakingDefault: true,
    writingDefault: false,
    teachers: [lin, wang],
    classes: [cls('a1', [lin], ['s1', 's2']), cls('a2', [lin, wang], ['s2', 's3'], { writingOverride: true }), cls('a3', [wang], ['s4'])],
  },
  {
    id: 'B',
    name: 'School B',
    code: 'BB',
    speakingDefault: false,
    writingDefault: true,
    teachers: [lin, chen],
    classes: [cls('b1', [lin], ['s5']), cls('b2', [chen], [])],
  },
  { id: 'C', name: 'School C', code: 'CC', speakingDefault: true, writingDefault: true, teachers: [], classes: [] },
];

describe('buildTree', () => {
  it('lists only that school classes under a teacher who belongs to two schools', () => {
    const tree = buildTree({ id: 'admin', role: 'ADMIN' }, rows);
    const a = tree.find((s) => s.id === 'A')!;
    const b = tree.find((s) => s.id === 'B')!;
    expect(a.teachers.find((t) => t.id === lin.id)!.classes.map((c) => c.id)).toEqual(['a1', 'a2']);
    expect(b.teachers.find((t) => t.id === lin.id)!.classes.map((c) => c.id)).toEqual(['b1']);
  });

  it('shows a co-taught class once under each teacher of the school', () => {
    const a = buildTree({ id: 'admin', role: 'ADMIN' }, rows).find((s) => s.id === 'A')!;
    const withA2 = a.teachers.filter((t) => t.classes.some((c) => c.id === 'a2')).map((t) => t.id);
    expect(withA2.sort()).toEqual([lin.id, wang.id]);
    expect(a.teachers.find((t) => t.id === lin.id)!.classes.filter((c) => c.id === 'a2')).toHaveLength(1);
    expect(a.classCount).toBe(3);
    expect(a.studentCount).toBe(4);
    expect(a.teacherCount).toBe(2);
  });

  it('resolves class platforms and student counts', () => {
    const a = buildTree({ id: 'admin', role: 'ADMIN' }, rows).find((s) => s.id === 'A')!;
    const classes = a.teachers.find((t) => t.id === lin.id)!.classes;
    expect(classes.find((c) => c.id === 'a1')).toMatchObject({ platforms: ['speaking'], studentCount: 2 });
    expect(classes.find((c) => c.id === 'a2')).toMatchObject({ platforms: ['speaking', 'writing'], studentCount: 2 });
  });

  it('shows a teacher only the schools they belong to and only their classes', () => {
    const tree = buildTree({ id: lin.id, role: 'TEACHER' }, rows);
    expect(tree.map((s) => s.id)).toEqual(['A', 'B']);
    const a = tree[0]!;
    expect(a.teachers.map((t) => t.id)).toEqual([lin.id]);
    expect(a.teachers[0]!.classes.map((c) => c.id)).toEqual(['a1', 'a2']);
    expect(a.classCount).toBe(2);
    expect(a.studentCount).toBe(3);
    expect(tree[1]!.teachers[0]!.classes.map((c) => c.id)).toEqual(['b1']);
  });

  it('gives an admin every school including ones without teachers', () => {
    const tree = buildTree({ id: 'admin', role: 'ADMIN' }, rows);
    expect(tree.map((s) => s.id)).toEqual(['A', 'B', 'C']);
    expect(tree[2]).toMatchObject({ teacherCount: 0, classCount: 0, studentCount: 0, teachers: [] });
  });

  it('lists classes without a teacher for admins only', () => {
    const orphan = [{ ...rows[0]!, classes: [...rows[0]!.classes, cls('a4', [], ['s9'])] }];
    const admin = buildTree({ id: 'admin', role: 'ADMIN' }, orphan);
    expect(admin[0]?.unassignedClasses).toEqual([{ id: 'a4', name: 'class-a4', platforms: ['speaking'], studentCount: 1 }]);
    expect(admin[0]?.classCount).toBe(4);
    const teacher = buildTree({ id: 't-lin', role: 'TEACHER' }, orphan);
    expect(teacher[0]?.unassignedClasses).toEqual([]);
  });

  it('gives students nothing', () => {
    expect(buildTree({ id: 's1', role: 'STUDENT' }, rows)).toEqual([]);
  });
});
