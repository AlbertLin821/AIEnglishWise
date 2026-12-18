export type Platform = 'speaking' | 'writing';
export type Role = 'ADMIN' | 'TEACHER' | 'STUDENT';

const ORDER: Platform[] = ['speaking', 'writing'];

function ordered(platforms: Iterable<Platform>): Platform[] {
  const set = new Set(platforms);
  return ORDER.filter((p) => set.has(p));
}

export interface ClassOverrides {
  speakingOverride: boolean | null;
  writingOverride: boolean | null;
}

export interface SchoolDefaults {
  speakingDefault: boolean;
  writingDefault: boolean;
}

/** Override wins when set; null falls back to the school default. */
export function classPlatforms(cls: ClassOverrides, school: SchoolDefaults): Platform[] {
  const out: Platform[] = [];
  if (cls.speakingOverride ?? school.speakingDefault) out.push('speaking');
  if (cls.writingOverride ?? school.writingDefault) out.push('writing');
  return out;
}

export interface AccessIdentity {
  role: Role;
  speakingEnabled: boolean;
  writingEnabled: boolean;
  disabledAt?: Date | null;
}

export interface ClassWithPlatforms {
  platforms: Platform[];
}

/** Staff use their own flags; students get the union over their active classes. */
export function platformAccess(identity: AccessIdentity, activeClasses: ClassWithPlatforms[]): Platform[] {
  if (identity.disabledAt) return [];
  if (identity.role === 'STUDENT') return ordered(activeClasses.flatMap((c) => c.platforms));
  return ordered([
    ...(identity.speakingEnabled ? (['speaking'] as const) : []),
    ...(identity.writingEnabled ? (['writing'] as const) : []),
  ]);
}

/**
 * Platforms the student only has history on (read-only): (active class platforms ∪
 * platforms they have a link on) minus current access. A link only exists once the
 * platform was open for them, so ended memberships and since-closed classes count only
 * through links, never through what a class runs today. Staff and disabled identities have none.
 */
export function historyPlatforms(student: AccessIdentity, activeClasses: ClassWithPlatforms[], linked: Platform[] = []): Platform[] {
  if (student.role !== 'STUDENT' || student.disabledAt) return [];
  const current = new Set(platformAccess(student, activeClasses));
  return ordered([...activeClasses.flatMap((c) => c.platforms), ...linked]).filter((p) => !current.has(p));
}

/** Platforms the class enables that the teacher account lacks. Empty means assignable. */
export function missingTeacherPlatforms(
  teacher: { speakingEnabled: boolean; writingEnabled: boolean },
  classPlatformList: Platform[],
): Platform[] {
  return ordered(classPlatformList).filter((p) => !(p === 'speaking' ? teacher.speakingEnabled : teacher.writingEnabled));
}

export interface Actor {
  id: string;
  role: Role;
}

export function canManageClass(actor: Actor, cls: { teacherIds: string[] }): boolean {
  if (actor.role === 'ADMIN') return true;
  return actor.role === 'TEACHER' && cls.teacherIds.includes(actor.id);
}

export function canSeeSchool(actor: Actor, schoolTeacherIds: string[]): boolean {
  if (actor.role === 'ADMIN') return true;
  return actor.role === 'TEACHER' && schoolTeacherIds.includes(actor.id);
}
