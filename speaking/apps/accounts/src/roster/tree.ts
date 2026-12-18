import { classPlatforms, type Actor, type Platform } from '../access/rules.js';

export interface TreeClassRow {
  id: string;
  name: string;
  speakingOverride: boolean | null;
  writingOverride: boolean | null;
  teachers: { id: string; name: string; lead: boolean }[];
  /** Active (not removed) students. */
  studentIds: string[];
}

export interface TreeSchoolRow {
  id: string;
  name: string;
  code: string;
  speakingDefault: boolean;
  writingDefault: boolean;
  /** Everyone who belongs to the school, including teachers with no class yet. */
  teachers: { id: string; name: string; account: string }[];
  /** Live (not deleted) classes. */
  classes: TreeClassRow[];
}

export interface TreeClass {
  id: string;
  name: string;
  platforms: Platform[];
  studentCount: number;
}

export interface TreeTeacher {
  id: string;
  name: string;
  /** Sign-in account. Admins use it to tell namesakes apart. */
  account: string;
  classes: TreeClass[];
}

export interface TreeSchool {
  id: string;
  name: string;
  code: string;
  speakingDefault: boolean;
  writingDefault: boolean;
  teacherCount: number;
  classCount: number;
  studentCount: number;
  teachers: TreeTeacher[];
  /** Admins only: live classes that have no teacher row, so they would otherwise be invisible. */
  unassignedClasses: TreeClass[];
}

/**
 * Admins get every school with every teacher. A teacher gets only the schools they belong
 * to and only themselves with the classes they teach. A class taught by several teachers
 * is listed under each of them, but counted once in the school totals.
 */
export function buildTree(actor: Actor, rows: TreeSchoolRow[]): TreeSchool[] {
  if (actor.role === 'STUDENT') return [];
  const out: TreeSchool[] = [];
  for (const school of rows) {
    const member = school.teachers.some((t) => t.id === actor.id);
    if (actor.role === 'TEACHER' && !member) continue;
    const visibleTeachers = actor.role === 'ADMIN' ? school.teachers : school.teachers.filter((t) => t.id === actor.id);
    const visibleClasses = new Map<string, TreeClassRow>();
    const teachers: TreeTeacher[] = visibleTeachers.map((t) => ({
      id: t.id,
      name: t.name,
      account: t.account,
      classes: school.classes
        .filter((c) => c.teachers.some((ct) => ct.id === t.id))
        .map((c) => {
          visibleClasses.set(c.id, c);
          return { id: c.id, name: c.name, platforms: classPlatforms(c, school), studentCount: c.studentIds.length };
        }),
    }));
    if (actor.role === 'ADMIN') for (const c of school.classes) visibleClasses.set(c.id, c);
    const students = new Set<string>();
    for (const c of visibleClasses.values()) for (const id of c.studentIds) students.add(id);
    out.push({
      id: school.id,
      name: school.name,
      code: school.code,
      speakingDefault: school.speakingDefault,
      writingDefault: school.writingDefault,
      teacherCount: teachers.length,
      classCount: visibleClasses.size,
      studentCount: students.size,
      teachers,
      unassignedClasses:
        actor.role === 'ADMIN'
          ? school.classes
              .filter((c) => c.teachers.length === 0)
              .map((c) => ({ id: c.id, name: c.name, platforms: classPlatforms(c, school), studentCount: c.studentIds.length }))
          : [],
    });
  }
  return out;
}
