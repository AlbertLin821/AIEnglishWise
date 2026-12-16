import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { StudentsService } from '../students/students.service';
import { individualPasswords, resetPasswords, studentPassword } from './student-password';

const fresh = () => randomBytes(18).toString('base64url');
const admin = { id: 1, role: 'admin' };

describe('student credentials', () => {

  it('requires distinct, complete credentials with a one-student legacy option', () => {
    const p = fresh();
    expect(() => individualPasswords([undefined])).toThrow();
    expect(() => individualPasswords([p, p])).toThrow();
    expect(() => individualPasswords([undefined, undefined], p)).toThrow();
    expect(() => resetPasswords({ studentIds: [1, 2], passwords: [p] })).toThrow();
    expect(() => resetPasswords({ studentIds: [1], password: p, passwords: [p] })).toThrow();
    expect(() => resetPasswords({ studentIds: [1], password: p })).toThrow();
    expect(resetPasswords({ studentIds: [1], password: '000000' })).toEqual(['000000']);
    expect(resetPasswords({ studentIds: [1, 2], passwords: ['000000', '000000'] })).toEqual(['000000', '000000']);
  });

  it('accepts a short first password only when it is the account itself', () => {
    expect(individualPasswords(['s01', 'S02'], undefined, ['s01', 's02'])).toEqual(['s01', 'S02']);
    expect(studentPassword('ab', 'ab')).toBe('ab');
    expect(() => studentPassword('ab')).toThrow();
    expect(() => studentPassword('ab', 'abc')).toThrow();
    expect(() => studentPassword(' ab', ' ab')).toThrow();
    expect(() => individualPasswords(['s01'], undefined, ['other'])).toThrow();
  });

  it('imports only new credentials and returns only newly created account identifiers', async () => {
    const old = { studentId: 'existing', name: 'Student', schoolName: 'School' };
    const students = [old, { ...old, studentId: 'new' }].map(row => ({ ...row, initialPassword: fresh() }));
    const createMany = jest.fn();
    const update = jest.fn();
    const tx = {
      class: { findUnique: async () => ({ id: 1 }) },
      student: { findMany: async () => [old], createMany, update },
      studentClass: { createMany: jest.fn(), updateMany: jest.fn() },
    };
    const prisma = { ...tx, $transaction: async (work: (db: unknown) => Promise<unknown>) => work(tx) };
    const service = new StudentsService(prisma as never, {} as never, {} as never);
    const result = await service.bulkImport(students, 1, admin);
    expect(result.createdAccounts).toEqual(['new']);
    expect(update).not.toHaveBeenCalled();
    const saved = createMany.mock.lastCall[0].data;
    expect(saved).toHaveLength(1);
    expect('initialPassword' in saved[0]).toBe(false);
    expect(await bcrypt.compare(students[1].initialPassword, saved[0].passwordHash)).toBe(true);
    expect(JSON.stringify(result).includes(students[1].initialPassword)).toBe(false);
    const duplicate = await service.bulkImport([students[0], students[0]], 1, admin);
    expect(duplicate.createdAccounts).toHaveLength(0);
    expect(createMany).toHaveBeenCalledTimes(1);
  });

  it('only applies a supplied password after claiming a pending request', async () => {
    const update = jest.fn();
    const tx = {
      student: { update, findUnique: async () => ({ id: 2, classes: [] }) },
      studentPasswordResetRequest: {
        findUnique: async () => ({ studentId: 2, student: { studentId: 'student' } }),
        updateMany: jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 }),
      },
    };
    const prisma = { ...tx, $transaction: async (work: (db: unknown) => Promise<unknown>) => work(tx) };
    const service = new AuthService(prisma as never, {} as never);
    await expect(service.resolveStudentPasswordReset(9, admin, '')).rejects.toThrow();
    const password = '000000';
    const result = await service.resolveStudentPasswordReset(9, admin, password);
    expect(JSON.stringify(result).includes(password)).toBe(false);
    expect(await bcrypt.compare(password, update.mock.lastCall[0].data.passwordHash)).toBe(true);
    expect(update.mock.lastCall[0].data.authVersion).toEqual({ increment: 1 });
    await expect(service.resolveStudentPasswordReset(9, admin, password)).rejects.toThrow();
    expect(update).toHaveBeenCalledTimes(1);
  });
});
