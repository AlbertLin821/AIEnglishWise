export const STUDENT_NUMBER = /^[A-Za-z0-9]{1,20}$/;

export interface ImportRow {
  studentNumber: string;
  name: string;
}

export interface ExistingAccount {
  id: string;
  schoolId: string | null;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
}

export type ImportRejectCode = 'INVALID_STUDENT_NUMBER' | 'DUPLICATE_IN_FILE' | 'STUDENT_IN_OTHER_SCHOOL' | 'ACCOUNT_TAKEN';

export interface ImportPlan {
  creates: { row: number; account: string; studentNumber: string; name: string }[];
  updates: { row: number; identityId: string; name: string }[];
  rejected: { row: number; code: ImportRejectCode }[];
}

export const studentAccount = (schoolCode: string, studentNumber: string) => `${schoolCode}-${studentNumber}`.toUpperCase();

/**
 * Pure planner. `existing` maps upper-case account to the identity holding it, `aliases`
 * holds upper-case old account names that still resolve to some student. Rows are 1-based.
 */
export function planImport(
  school: { id: string; code: string },
  rows: ImportRow[],
  existing: Map<string, ExistingAccount>,
  aliases: Set<string>,
): ImportPlan {
  const plan: ImportPlan = { creates: [], updates: [], rejected: [] };
  const seen = new Set<string>();
  rows.forEach((input, index) => {
    const row = index + 1;
    const number = typeof input.studentNumber === 'string' ? input.studentNumber.trim() : '';
    if (!STUDENT_NUMBER.test(number)) {
      plan.rejected.push({ row, code: 'INVALID_STUDENT_NUMBER' });
      return;
    }
    const studentNumber = number.toUpperCase();
    if (seen.has(studentNumber)) {
      plan.rejected.push({ row, code: 'DUPLICATE_IN_FILE' });
      return;
    }
    seen.add(studentNumber);
    const account = studentAccount(school.code, studentNumber);
    const found = existing.get(account);
    if (found) {
      if (found.role !== 'STUDENT') plan.rejected.push({ row, code: 'ACCOUNT_TAKEN' });
      else if (found.schoolId !== school.id) plan.rejected.push({ row, code: 'STUDENT_IN_OTHER_SCHOOL' });
      else plan.updates.push({ row, identityId: found.id, name: input.name });
      return;
    }
    if (aliases.has(account)) {
      plan.rejected.push({ row, code: 'ACCOUNT_TAKEN' });
      return;
    }
    plan.creates.push({ row, account, studentNumber, name: input.name });
  });
  return plan;
}
