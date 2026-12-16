import { expect, it } from 'vitest';
import { accountSchema, loginSchema, registerSchema } from './auth.js';

it('accepts student IDs without changing case or leading zeroes', () => {
  for (const id of ['S00123', '001234', 'demo01']) {
    expect(loginSchema.parse({ email: ' ' + id + ' ', password: id })).toEqual({ email: id, password: id });
  }
  expect(accountSchema.parse('Student@Example.org')).toBe('student@example.org');
  for (const id of ['', 'a b', 'x'.repeat(255)]) expect(accountSchema.safeParse(id).success).toBe(false);
  expect(registerSchema.safeParse({ email: 'S00123', name: 'Alex', password: 'test-password' }).success).toBe(false);
});
