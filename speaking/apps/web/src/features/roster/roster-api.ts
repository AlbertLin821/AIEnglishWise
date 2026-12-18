import { getAccessToken, refreshSession } from '../../lib/api';

/**
 * Client for the account center roster and staff routes (`/accounts/api`) and for the two
 * platform credit APIs. All of them take the same bearer token.
 * The response types mirror apps/accounts (roster.service, tree, staff.service).
 */
export type Platform = 'speaking' | 'writing';

export interface TreeClass {
  id: string;
  name: string;
  platforms: Platform[];
  studentCount: number;
}
export interface TreeTeacher {
  id: string;
  name: string;
  /** Sign-in account, used to tell namesakes apart. */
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
  /** Admins only: classes with no teacher yet. */
  unassignedClasses: TreeClass[];
}

export interface SchoolTeacher {
  id: string;
  name: string;
  speakingEnabled: boolean;
  writingEnabled: boolean;
}

export interface ClassDetail {
  id: string;
  name: string;
  schoolId: string;
  platforms: Platform[];
  speakingOverride: boolean | null;
  writingOverride: boolean | null;
  /** The platform's own class id (for class credits); null until the class reached that platform. */
  speakingLocalId: string | null;
  writingLocalId: string | null;
  teachers: { id: string; name: string; lead: boolean }[];
  students: { id: string; account: string; name: string; platforms: Platform[] }[];
}

export interface PasswordRequest {
  id: string;
  studentId: string;
  account: string;
  name: string;
  createdAt: string;
  classes: { id: string; name: string }[];
}

export interface ImportResult {
  created: number;
  updated: number;
  rejected: { row: number; code: string }[];
}

export interface Staff {
  id: string;
  name: string;
  account: string;
  role: 'ADMIN' | 'TEACHER';
  speakingEnabled: boolean;
  writingEnabled: boolean;
  disabledAt: string | null;
  speakingLocalId: string | null;
  writingLocalId: string | null;
}
export interface StaffTree {
  admins: Staff[];
  unassigned: Staff[];
  schools: { id: string; name: string; teachers: Staff[] }[];
}

/** Error body from the account center: `{ code, ...details }`. */
export class RosterError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'RosterError';
  }
  /** Platforms named by TEACHER_PLATFORM_MISSING. */
  get missing(): Platform[] {
    const value = this.details.missing;
    return Array.isArray(value) ? value.filter((p): p is Platform => p === 'speaking' || p === 'writing') : [];
  }
}

const ACCOUNTS_BASE: string = import.meta.env?.VITE_ACCOUNTS_BASE_URL ?? '/accounts/api';
const SPEAKING_BASE: string = import.meta.env?.VITE_API_BASE_URL ?? `${import.meta.env?.BASE_URL ?? '/speaking/'}api`;
const WRITING_BASE = '/api';

async function call<T>(base: string, method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && retry && (await refreshSession())) return call<T>(base, method, path, body, false);
  if (!response.ok) {
    let payload: Record<string, unknown> = {};
    try {
      payload = await response.json();
    } catch {
      // Not JSON; the status alone decides the message.
    }
    const code = typeof payload.code === 'string' ? payload.code : response.status === 404 ? 'NOT_FOUND' : response.status === 400 ? 'INVALID_INPUT' : 'UNKNOWN';
    throw new RosterError(typeof payload.message === 'string' ? payload.message : `Request failed with status ${response.status}`, response.status, code, payload);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json().catch(() => undefined)) as T;
}

const accounts = <T>(method: string, path: string, body?: unknown) => call<T>(ACCOUNTS_BASE, method, path, body);

/** i18n key for an error code from the account center. */
export function rosterErrorKey(error: unknown): string {
  const code = error instanceof RosterError ? error.code : 'UNKNOWN';
  const known = [
    'TEACHER_PLATFORM_MISSING', 'TEACHER_NOT_IN_SCHOOL', 'CLASS_PLATFORM_CLOSED', 'ACCOUNT_TAKEN', 'SCHOOL_EXISTS', 'LAST_LEAD',
    'TEACHER_HAS_CLASSES', 'TEACHER_PLATFORM_IN_USE', 'CANNOT_MODIFY_SELF', 'CONFLICT_RETRY', 'INVALID_INPUT', 'INVALID_SCHOOL_CODE',
    'NOT_CLASS_TEACHER', 'LEAD_ONLY', 'FORBIDDEN', 'NOT_FOUND', 'SCHOOL_NOT_EMPTY',
    'INVALID_STUDENT_NUMBER', 'DUPLICATE_IN_FILE', 'STUDENT_IN_OTHER_SCHOOL', 'STUDENT_IN_OTHER_CLASS',
  ];
  return `roster.error.${known.includes(code) ? code : 'UNKNOWN'}`;
}

export const rosterApi = {
  tree: () => accounts<TreeSchool[]>('GET', '/roster/tree'),
  schoolTeachers: (schoolId: string) => accounts<SchoolTeacher[]>('GET', `/roster/schools/${schoolId}/teachers`),
  getClass: (id: string) => accounts<ClassDetail>('GET', `/roster/classes/${id}`),
  passwordRequests: () => accounts<PasswordRequest[]>('GET', '/roster/password-requests'),
  createSchool: (body: { name: string; code: string; speakingDefault: boolean; writingDefault: boolean }) =>
    accounts<{ id: string }>('POST', '/roster/schools', body),
  updateSchool: (id: string, body: { name?: string; speakingDefault?: boolean; writingDefault?: boolean }) =>
    accounts<unknown>('PATCH', `/roster/schools/${id}`, body),
  deleteSchool: (id: string) => accounts<unknown>('DELETE', `/roster/schools/${id}`),
  addSchoolTeacher: (schoolId: string, teacherId: string) => accounts<unknown>('PUT', `/roster/schools/${schoolId}/teachers/${teacherId}`),
  removeSchoolTeacher: (schoolId: string, teacherId: string) => accounts<unknown>('DELETE', `/roster/schools/${schoolId}/teachers/${teacherId}`),
  createClass: (body: { schoolId: string; name: string }) => accounts<{ id: string }>('POST', '/roster/classes', body),
  renameClass: (id: string, name: string) => accounts<unknown>('PATCH', `/roster/classes/${id}`, { name }),
  deleteClass: (id: string) => accounts<unknown>('DELETE', `/roster/classes/${id}`),
  setClassPlatforms: (id: string, body: { speakingOverride: boolean | null; writingOverride: boolean | null }) =>
    accounts<unknown>('PATCH', `/roster/classes/${id}/platforms`, body),
  putClassTeacher: (classId: string, teacherId: string, lead: boolean) =>
    accounts<unknown>('PUT', `/roster/classes/${classId}/teachers/${teacherId}`, { lead }),
  removeClassTeacher: (classId: string, teacherId: string) => accounts<unknown>('DELETE', `/roster/classes/${classId}/teachers/${teacherId}`),
  /** Admin only. Students move with the class and get the new school code. */
  moveClass: (classId: string, schoolId: string) => accounts<unknown>('POST', `/roster/classes/${classId}/move`, { schoolId }),
  /** Admin only. The teacher's classes in the old school move along. */
  moveTeacher: (teacherId: string, fromSchoolId: string, toSchoolId: string) =>
    accounts<{ classIds: string[] }>('POST', `/roster/teachers/${teacherId}/move`, { fromSchoolId, toSchoolId }),
  importStudents: (classId: string, body: { rows: { studentNumber: string; name: string }[] }) =>
    accounts<ImportResult>('POST', `/roster/classes/${classId}/students/import`, body),
  createStudent: (classId: string, body: { studentNumber: string; name: string }) =>
    accounts<unknown>('POST', `/roster/classes/${classId}/students`, body),
  removeStudent: (classId: string, studentId: string) => accounts<unknown>('DELETE', `/roster/classes/${classId}/students/${studentId}`),
  renameStudent: (studentId: string, name: string) => accounts<unknown>('PATCH', `/roster/students/${studentId}`, { name }),
  /** Back to the default password; the student picks a new one at the next sign-in. */
  resetPassword: (studentId: string) => accounts<unknown>('POST', `/roster/students/${studentId}/reset-password`),

  staffTree: () => accounts<StaffTree>('GET', '/staff/tree'),
  createStaff: (body: {
    name: string; email: string; password: string; role: 'ADMIN' | 'TEACHER';
    speakingEnabled: boolean; writingEnabled: boolean; schoolIds: string[];
  }) => accounts<Staff>('POST', '/staff', body),
  updateStaff: (id: string, body: { name?: string; role?: 'ADMIN' | 'TEACHER'; speakingEnabled?: boolean; writingEnabled?: boolean; disabled?: boolean }) =>
    accounts<Staff>('PATCH', `/staff/${id}`, body),
};

/** AI credits stay on each platform; both are addressed by the teacher's local id there. */
export interface CreditBalances {
  speaking: number | null;
  writing: number | null;
}

/** undefined: unknown (not synced or unreadable); null: the class uses teacher credits. */
export interface ClassCreditBalances {
  speaking: number | null | undefined;
  writing: number | null | undefined;
}

export const creditApi = {
  async balances(staff: Pick<Staff, 'speakingLocalId' | 'writingLocalId'>): Promise<CreditBalances> {
    const [speaking, writing] = await Promise.all([
      staff.speakingLocalId
        ? call<{ id: string; remaining: number }[]>(SPEAKING_BASE, 'GET', '/account-security/credits/teachers').then(
            (rows) => rows.find((row) => row.id === staff.speakingLocalId)?.remaining ?? null,
            () => null,
          )
        : null,
      staff.writingLocalId
        ? call<{ id: number; aiCredits: number }[]>(WRITING_BASE, 'GET', '/teachers').then(
            (rows) => rows.find((row) => String(row.id) === staff.writingLocalId)?.aiCredits ?? null,
            () => null,
          )
        : null,
    ]);
    return { speaking, writing };
  },
  /** Class activity credits; remaining null means the class still uses its teacher's credits. */
  async classBalances(cls: Pick<ClassDetail, 'speakingLocalId' | 'writingLocalId'>): Promise<ClassCreditBalances> {
    const read = (base: string, path: string) =>
      call<{ remaining: number | null }>(base, 'GET', path).then((row) => row.remaining, () => undefined);
    const [speaking, writing] = await Promise.all([
      cls.speakingLocalId ? read(SPEAKING_BASE, `/account-security/credits/classes/${cls.speakingLocalId}`) : undefined,
      cls.writingLocalId ? read(WRITING_BASE, `/teachers/classes/${cls.writingLocalId}/credits`) : undefined,
    ]);
    return { speaking, writing };
  },
  grantClass: (platform: Platform, localId: string, amount: number, requestId: string) =>
    platform === 'speaking'
      ? call<unknown>(SPEAKING_BASE, 'POST', `/account-security/credits/classes/${localId}/grants`, { amount, requestId })
      : call<unknown>(WRITING_BASE, 'POST', `/teachers/classes/${localId}/credits`, { amount, requestId }),
  grant: (platform: Platform, localId: string, amount: number, requestId: string) =>
    platform === 'speaking'
      ? call<unknown>(SPEAKING_BASE, 'POST', `/account-security/credits/teachers/${localId}/grants`, { amount, requestId })
      : call<unknown>(WRITING_BASE, 'POST', `/teachers/${localId}/credits`, { amount, requestId }),
};
