import { validate } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { ChangeStudentPasswordDto } from './auth.controller';

describe('student password policy', () => {
  const student = { id: 1, authVersion: 0, passwordHash: '' };
  const updateMany = jest.fn().mockResolvedValue({ count: 1 });
  const service = new AuthService({ student: { findUnique: async () => student, updateMany } } as never, {} as never);
  beforeAll(async () => { student.passwordHash = await bcrypt.hash('Current123!', 4); });

  it('accepts a six-character student password at the HTTP boundary and hashes the full password', async () => {
    const dto = Object.assign(new ChangeStudentPasswordDto(), { currentPassword: 'Current123!', newPassword: 'Ab1234' });
    expect(await validate(dto)).toHaveLength(0);
    await service.changeStudentPassword(1, dto.currentPassword, dto.newPassword);
    expect(await bcrypt.compare('Ab1234', updateMany.mock.lastCall[0].data.passwordHash)).toBe(true);
  });
  it('rejects five-character student passwords', async () => {
    const dto = Object.assign(new ChangeStudentPasswordDto(), { currentPassword: 'Current123!', newPassword: '12345' });
    expect((await validate(dto)).length).toBeGreaterThan(0);
    await expect(service.changeStudentPassword(1, dto.currentPassword, dto.newPassword)).rejects.toThrow('6');
  });
  it('keeps the staff hashing policy at eight characters', async () => {
    await expect(service.hashPassword('Ab12345')).rejects.toThrow('8');
  });
  it('retains the bcrypt byte limit for student passwords', async () => {
    await expect(service.hashPassword('字'.repeat(25), 6)).rejects.toThrow('72');
  });
});
