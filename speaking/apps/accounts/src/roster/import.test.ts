import { describe, expect, it } from 'vitest';

import { planImport } from './import.js';

const school = { id: 'school-a', code: 'KS' };

describe('planImport', () => {
  it('creates new students with upper-case account names', () => {
    const plan = planImport(school, [{ studentNumber: '1301a', name: 'Amy' }], new Map(), new Set());
    expect(plan.creates).toEqual([{ row: 1, account: 'KS-1301A', studentNumber: '1301A', name: 'Amy' }]);
    expect(plan.updates).toEqual([]);
    expect(plan.rejected).toEqual([]);
  });

  it('updates an existing account of the same school instead of creating a duplicate', () => {
    const existing = new Map([['KS-1301', { id: 'id-1', schoolId: 'school-a', role: 'STUDENT' as const }]]);
    const plan = planImport(school, [{ studentNumber: '1301', name: 'New Name' }], existing, new Set());
    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([{ row: 1, identityId: 'id-1', name: 'New Name' }]);
  });

  it('rejects an account that exists in another school', () => {
    const existing = new Map([['KS-1301', { id: 'id-1', schoolId: 'school-b', role: 'STUDENT' as const }]]);
    const plan = planImport(school, [{ studentNumber: '1301', name: 'X' }], existing, new Set());
    expect(plan.rejected).toEqual([{ row: 1, code: 'STUDENT_IN_OTHER_SCHOOL' }]);
    expect(plan.updates).toEqual([]);
  });

  it('rejects the second row with the same student number in the file', () => {
    const plan = planImport(
      school,
      [
        { studentNumber: '1301', name: 'A' },
        { studentNumber: '1301', name: 'B' },
        { studentNumber: '1301'.toLowerCase(), name: 'C' },
      ],
      new Map(),
      new Set(),
    );
    expect(plan.creates).toHaveLength(1);
    expect(plan.rejected).toEqual([
      { row: 2, code: 'DUPLICATE_IN_FILE' },
      { row: 3, code: 'DUPLICATE_IN_FILE' },
    ]);
  });

  it('rejects a bad student number', () => {
    const plan = planImport(
      school,
      [
        { studentNumber: 'a b', name: 'A' },
        { studentNumber: '', name: 'B' },
        { studentNumber: 'x'.repeat(21), name: 'C' },
      ],
      new Map(),
      new Set(),
    );
    expect(plan.rejected.map((r) => r.code)).toEqual(['INVALID_STUDENT_NUMBER', 'INVALID_STUDENT_NUMBER', 'INVALID_STUDENT_NUMBER']);
  });

  it('rejects an account that is an alias of another student', () => {
    const plan = planImport(school, [{ studentNumber: '1301', name: 'A' }], new Map(), new Set(['KS-1301']));
    expect(plan.rejected).toEqual([{ row: 1, code: 'ACCOUNT_TAKEN' }]);
  });
});
