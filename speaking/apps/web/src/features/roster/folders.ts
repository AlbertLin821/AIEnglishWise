import type { Platform, Staff, StaffTree, TreeClass, TreeSchool, TreeTeacher } from './roster-api';

/** A class as one folder: the tree lists it under each of its teachers, a folder lists it once. */
export interface FolderClass {
  id: string;
  name: string;
  studentCount: number;
  platforms: Platform[];
  teachers: { id: string; name: string }[];
}

/** Classes of a school, one per id. Those without a teacher come first, the rest in the order the tree gives them. */
export function classesOf(school: TreeSchool): FolderClass[] {
  const byId = new Map<string, FolderClass>();
  const add = (cls: TreeClass, teacher?: TreeTeacher) => {
    let entry = byId.get(cls.id);
    if (!entry) {
      entry = { id: cls.id, name: cls.name, studentCount: cls.studentCount, platforms: cls.platforms, teachers: [] };
      byId.set(cls.id, entry);
    }
    if (teacher && !entry.teachers.some((x) => x.id === teacher.id)) entry.teachers.push({ id: teacher.id, name: teacher.name });
  };
  // Teachers only see their own classes, so the unassigned list can be missing.
  for (const cls of school.unassignedClasses ?? []) add(cls);
  for (const teacher of school.teachers) for (const cls of teacher.classes) add(cls, teacher);
  return [...byId.values()];
}

type TeacherName = Pick<TreeTeacher, 'name' | 'account'>;
const fold = (text: string) => text.trim().toLowerCase();

/**
 * Namesakes in one school are different accounts: show the account so they can be told apart.
 * `format` writes the pair in the reader's language; the default is the Chinese form.
 */
export function teacherLabels(
  teachers: readonly TeacherName[],
  format: (name: string, account: string) => string = (name, account) => `${name}（${account}）`,
) {
  // Count once for the complete school, not once per row on each search keystroke.
  const counts = new Map<string, number>();
  for (const teacher of teachers) {
    const name = fold(teacher.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (teacher: TeacherName) => (counts.get(fold(teacher.name)) ?? 0) > 1 ? format(teacher.name, teacher.account) : teacher.name;
}

/** A typed lead can be an exact option, account, or name. A partial match has to be unique. */
export function findLead<T extends TeacherName>(teachers: readonly T[], label: (teacher: T) => string, text: string): T | 'many' | null {
  const needle = fold(text);
  if (!needle) return null;
  const exact = teachers.filter((teacher) => fold(label(teacher)) === needle || fold(teacher.name) === needle || fold(teacher.account) === needle);
  const matches = exact.length ? exact : teachers.filter((teacher) => matchesStaff(teacher, needle));
  return matches.length === 1 ? matches[0]! : matches.length ? 'many' : null;
}

/** Schools whose name or code contains the text, and classes whose name does. Blank text means every school and no classes. */
export function searchRoster(schools: TreeSchool[], text: string): { schools: TreeSchool[]; classes: { school: TreeSchool; cls: FolderClass }[] } {
  const needle = fold(text);
  if (!needle) return { schools, classes: [] };
  return {
    schools: schools.filter((s) => fold(s.name).includes(needle) || fold(s.code).includes(needle)),
    classes: schools.flatMap((school) => classesOf(school).filter((cls) => fold(cls.name).includes(needle)).map((cls) => ({ school, cls }))),
  };
}

/** Include classes of teachers whose sign-in account matched, even for namesakes. */
export function filterClasses(classes: FolderClass[], text: string, matchingTeachers: TreeTeacher[] = []): FolderClass[] {
  const needle = fold(text);
  if (!needle) return classes;
  const ids = new Set(matchingTeachers.map((teacher) => teacher.id));
  return classes.filter((cls) => fold(cls.name).includes(needle) || cls.teachers.some((x) => ids.has(x.id) || fold(x.name).includes(needle)));
}

// One union member per kind, so a kind narrows to exactly its own fields.
type OnSchool<K extends string> = K extends string ? { kind: K; school: TreeSchool } : never;
type OnClass<K extends string> = K extends string ? { kind: K; school: TreeSchool; cls: FolderClass } : never;
type OnTeacher<K extends string> = K extends string ? { kind: K; school: TreeSchool; teacher: TreeTeacher } : never;

/** What a menu choice on a school folder, a class folder or a teacher asks for. */
export type FolderAction =
  | { kind: 'addClass'; school: TreeSchool; teacher: TreeTeacher | null }
  | OnSchool<'addTeacher' | 'deleteSchool'>
  | OnClass<'addStudent' | 'deleteClass' | 'assignTeacher' | 'moveClass'>
  | OnTeacher<'moveTeacher' | 'removeTeacher'>;

/** Admins also add teachers and delete the school. Teachers only add classes. */
export function schoolMenu(school: TreeSchool, canManage: boolean): FolderAction[] {
  return [
    { kind: 'addClass', school, teacher: null },
    ...(canManage ? [{ kind: 'addTeacher', school } as const, { kind: 'deleteSchool', school } as const] : []),
  ];
}

/** Deleting is for an admin or a lead teacher; the class panel checks which the viewer is. */
export function classMenu(school: TreeSchool, cls: FolderClass, canManage: boolean): FolderAction[] {
  return [
    { kind: 'addStudent', school, cls },
    ...(canManage ? [{ kind: 'assignTeacher', school, cls } as const, { kind: 'moveClass', school, cls } as const] : []),
    { kind: 'deleteClass', school, cls },
  ];
}

/** Admins only: a class led by this teacher, moving the teacher, or taking them out of the school. */
export function teacherMenu(school: TreeSchool, teacher: TreeTeacher, canManage: boolean): FolderAction[] {
  if (!canManage) return [];
  return [{ kind: 'addClass', school, teacher }, { kind: 'moveTeacher', school, teacher }, { kind: 'removeTeacher', school, teacher }];
}

/** A class or a teacher on its way to another school, waiting for the admin's confirmation. */
export type RosterMove =
  | { kind: 'class'; cls: FolderClass; from: TreeSchool; to: TreeSchool }
  | { kind: 'teacher'; teacher: TreeTeacher; from: TreeSchool; to: TreeSchool };

/**
 * Who the moved teacher meets in the target school. The same account is the same person, so
 * the classes land under the teacher already there. A different account with the same name is
 * someone else, and nothing merges.
 */
export function teacherMatch(teacher: TreeTeacher, to: TreeSchool): { same: boolean; namesakes: TreeTeacher[] } {
  return {
    same: to.teachers.some((x) => x.id === teacher.id),
    namesakes: to.teachers.filter((x) => x.id !== teacher.id && x.name.trim() === teacher.name.trim()),
  };
}

/** Link to the schools, a school or a class. Parameters that are not about the place (such as `from`) are kept. */
export function rosterHref(params: URLSearchParams, schoolId?: string, classId?: string, staffId?: string): string {
  const next = new URLSearchParams(params);
  next.delete('school');
  next.delete('class');
  next.delete('staff');
  if (schoolId) next.set('school', schoolId);
  if (schoolId && classId) next.set('class', classId);
  else if (staffId) next.set('staff', staffId);
  const query = next.toString();
  return query ? `/roster?${query}` : '/roster';
}

export function matchesStaff(person: TeacherName, text: string): boolean {
  const needle = fold(text);
  return fold(person.name).includes(needle) || fold(person.account).includes(needle);
}

/** A school breadcrumb must refer to an actual membership, even after a transfer or removal. */
export function staffAt(tree: StaffTree, id: string, school?: TreeSchool): Staff | undefined {
  const match = (person: Staff) => person.id === id;
  // A teacher promoted to admin may still teach at this school but only appears in tree.admins.
  if (school && !school.teachers.some((teacher) => teacher.id === id)) return undefined;
  const other = tree.admins.find(match) ?? tree.unassigned.find(match);
  if (other) return other;
  for (const group of tree.schools) {
    const teacher = group.teachers.find(match);
    if (teacher) return teacher;
  }
  return undefined;
}

/**
 * A dialog that a folder's menu asks the next page to open. It rides in the history entry of that
 * visit, so leaving before the page has taken it drops it, and it cannot open on a later visit.
 */
export type RosterAsk =
  | { level: 'school'; kind: 'class' | 'teacher'; leadId?: string }
  | { level: 'class'; kind: 'add-student' | 'delete' | 'add-teacher' };

const ASK_KINDS: Record<RosterAsk['level'], readonly string[]> = {
  school: ['class', 'teacher'],
  class: ['add-student', 'delete', 'add-teacher'],
};

/**
 * What one visit keeps in its history entry: an ask, and whether the class was opened from its
 * school's page (so the entry before this one is that page). Nothing to keep is `null`.
 */
export function visitState(ask?: RosterAsk, fromSchool = false): { rosterAsk?: RosterAsk; rosterFromSchool?: true } | null {
  if (!ask && !fromSchool) return null;
  return { ...(ask ? { rosterAsk: ask } : {}), ...(fromSchool ? { rosterFromSchool: true as const } : {}) };
}

/** The history state that carries an ask. */
export const askState = (ask: RosterAsk) => visitState(ask);

/** Whether the entry before this one is the class's school page, so going back one step lands there. */
export const cameFromSchool = (state: unknown): boolean => (state as { rosterFromSchool?: unknown } | null | undefined)?.rosterFromSchool === true;

/** The same visit once its ask has been taken. */
export const withoutAsk = (state: unknown) => visitState(undefined, cameFromSchool(state));

/** The ask a history entry carries for this level. The same object every time, so an effect can depend on it. */
export function askAt<L extends RosterAsk['level']>(state: unknown, level: L): Extract<RosterAsk, { level: L }> | null {
  const ask = (state as { rosterAsk?: { level?: unknown; kind?: unknown } } | null | undefined)?.rosterAsk;
  if (!ask || ask.level !== level || typeof ask.kind !== 'string' || !ASK_KINDS[level].includes(ask.kind)) return null;
  return ask as Extract<RosterAsk, { level: L }>;
}

/**
 * Whether 「主要老師」 starts ticked when a teacher is added to a class. A class without a lead has
 * nobody who can manage it, so the first teacher added is meant to be the lead.
 */
export const leadByDefault = (teachers: { lead: boolean }[]): boolean => !teachers.some((x) => x.lead);

export interface RosterLocation {
  school: TreeSchool | null;
  classId: string | null;
  /** Whether the list of schools is a place this viewer can go back to. */
  showRoot: boolean;
}

/**
 * Where `?school=…&class=…` puts the viewer. A school or class that is gone, or that the viewer
 * cannot see, falls back one level. A teacher with a single school has no list of schools to
 * choose from and always lands inside it.
 */
export function locate(params: URLSearchParams, schools: TreeSchool[], admin: boolean): RosterLocation {
  const only = !admin && schools.length === 1 ? schools[0]! : null;
  const school = schools.find((s) => s.id === params.get('school')) ?? only;
  if (!school) return { school: null, classId: null, showRoot: true };
  const wanted = params.get('class');
  const classId = wanted && classesOf(school).some((c) => c.id === wanted) ? wanted : null;
  return { school, classId, showRoot: !only };
}

/**
 * Drop a deleted or inaccessible destination. The caller passes the account id only while it
 * is loading or when the admin can open it in this folder.
 */
export function settledHref(params: URLSearchParams, where: RosterLocation, staffId: string | null = null): string | null {
  const school = params.get('school');
  const cls = params.get('class');
  const schoolOk = school === null || school === where.school?.id;
  const classOk = cls === null || (school !== null && cls === where.classId);
  const staffOk = params.get('staff') === staffId;
  return schoolOk && classOk && staffOk ? null : rosterHref(params, where.school?.id, where.classId ?? undefined);
}
