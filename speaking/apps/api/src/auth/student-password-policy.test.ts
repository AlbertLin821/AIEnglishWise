import { describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { AccountSecurityService } from './account-security.service.js';

describe('role-specific password changes', () => {
  async function setup(role: string) {
    const passwordHash = await bcrypt.hash('Current123!', 4);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      user: { findUnique: async () => ({ id: 'test-user', role, authVersion: 0, passwordHash }) },
      $transaction: async (work: (tx: unknown) => Promise<unknown>) => work({ user: { updateMany }, refreshToken: { updateMany: vi.fn() } }),
    };
    return { service: new AccountSecurityService(prisma as never, {} as never), updateMany };
  }
  it('accepts and hashes a six-character student password', async () => {
    const { service, updateMany } = await setup('STUDENT');
    await service.changePassword('test-user', 'Current123!', 'Ab1234');
    expect(await bcrypt.compare('Ab1234', updateMany.mock.lastCall![0].data.passwordHash)).toBe(true);
  });
  it.each(['TEACHER', 'ADMIN'])('keeps %s passwords at eight characters', async role => {
    const { service, updateMany } = await setup(role);
    await expect(service.changePassword('test-user', 'Current123!', 'Ab12345')).rejects.toThrow('8');
    expect(updateMany).not.toHaveBeenCalled();
  });
  it.each(['12345', '字'.repeat(25)])('rejects invalid student password length without writing credentials', async password => {
    const { service, updateMany } = await setup('STUDENT');
    await expect(service.changePassword('test-user', 'Current123!', password)).rejects.toThrow();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
