import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { AccountSecurityService } from './account-security.service.js';
import { individualPasswords, resetPasswords, studentPassword } from './student-password.js';

const fresh = () => randomBytes(18).toString('base64url');
const admin = { id: 'admin', role: 'ADMIN' } as Parameters<AccountSecurityService['resolve']>[0];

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
    const students = ['existing@example.org', 'new@example.org'].map(email => ({
      email, name: 'Student', schoolName: 'School', initialPassword: fresh(),
    }));
    const createMany = vi.fn();
    const update = vi.fn();
    const tx = {
      speakingClass: { findFirst: async () => ({ id: 'room' }) },
      user: { findMany: vi.fn().mockResolvedValueOnce([{ email: students[0]!.email, role: 'STUDENT' }])
        .mockResolvedValue([{ id: 'existing' }, { id: 'new' }]), createMany, update },
      classMember: { createMany: vi.fn(), updateMany: vi.fn() },
    };
    const prisma = { ...tx, $transaction: async (work: (db: unknown) => Promise<unknown>) => work(tx) };
    const service = new AccountSecurityService(prisma as never, {} as never);
    const result = await service.importStudents(admin, { classId: 'room', students });
    expect(result.createdAccounts).toEqual([students[1]!.email]);
    expect(update).not.toHaveBeenCalled();
    const saved = createMany.mock.lastCall![0].data;
    expect(saved).toHaveLength(1);
    expect('initialPassword' in saved[0]).toBe(false);
    expect(await bcrypt.compare(students[1]!.initialPassword, saved[0].passwordHash)).toBe(true);
    expect(JSON.stringify(result).includes(students[1]!.initialPassword)).toBe(false);
    await expect(service.importStudents(admin, {
      classId: 'room', students: [students[0]!, students[0]!],
    })).rejects.toThrow();
    expect(createMany).toHaveBeenCalledTimes(1);
  });

  it('claims requests once, stores a hash and revokes previous sessions', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      user: { updateMany },
      refreshToken: { updateMany: vi.fn() },
      studentPasswordRequest: {
        findUnique: async () => ({ userId: 'student', student: { role: 'STUDENT' } }),
        updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 }),
      },
    };
    const prisma = { ...tx, $transaction: async (work: (db: unknown) => Promise<unknown>) => work(tx) };
    const service = new AccountSecurityService(prisma as never, {} as never);
    await expect(service.resolve(admin, 'request', '')).rejects.toThrow();
    const password = '000000';
    const result = await service.resolve(admin, 'request', password);
    expect(JSON.stringify(result).includes(password)).toBe(false);
    expect(await bcrypt.compare(password, updateMany.mock.lastCall![0].data.passwordHash)).toBe(true);
    expect(updateMany.mock.lastCall![0].data.authVersion).toEqual({ increment: 1 });
    await expect(service.resolve(admin, 'request', password)).rejects.toThrow();
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledTimes(1);
  });
});

it('queues a reset for the teacher using a student ID without sending email', async () => {
  const findUnique = vi.fn().mockResolvedValue({ id: 'student-id', role: 'STUDENT' });
  const create = vi.fn();
  const db = { user: { findUnique }, studentPasswordRequest: { create } };
  const service = new AccountSecurityService(db as never, {} as never);
  await expect(service.requestStudentReset('S00123')).resolves.toEqual({ accepted: true });
  expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'S00123' } }));
  expect(create).toHaveBeenCalledWith({ data: { userId: 'student-id' } });
  findUnique.mockResolvedValueOnce(null);
  await expect(service.requestStudentReset('unknown')).resolves.toEqual({ accepted: true });
  expect(create).toHaveBeenCalledTimes(1);
});
