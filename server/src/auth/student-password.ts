import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

// Reject the previously published shared password on writes only. Existing logins stay valid.
const retiredDigest = '337ce313895dec263fc259447294747912b36402d47205761bb0f3b7f21e5257';

/**
 * A student's first password may be their own account name at any length, so short accounts can be
 * imported with account = password. Any other student password needs at least 6 characters.
 */
export function studentPassword(value?: string, account?: string): string {
  const isAccount = typeof value === 'string' && account !== undefined && value.length > 0 && value.toLowerCase() === account.trim().toLowerCase();
  if (typeof value !== 'string' || value !== value.trim() || (!isAccount && value.length < 6) || Buffer.byteLength(value) > 72) {
    throw new BadRequestException('Student password requires at least 6 characters and at most 72 UTF-8 bytes, with no edge spaces');
  }
  if (createHash('sha256').update(value.toLowerCase()).digest('hex') === retiredDigest) {
    throw new BadRequestException('Choose a different student password');
  }
  return value;
}

export function individualPasswords(rows: (string | undefined)[], single?: string, accounts?: string[]): string[] {
  if (single !== undefined && (rows.length !== 1 || rows[0] !== undefined)) {
    throw new BadRequestException('Provide a separate password for each student');
  }
  const passwords = rows.map((value, index) => studentPassword(value ?? single, accounts?.[index]));
  if (new Set(passwords).size !== passwords.length) {
    throw new BadRequestException('Provide a different password for each student');
  }
  return passwords;
}

export function studentResetPassword(value?: string) {
  if (value !== '000000') throw new BadRequestException('Invalid student reset password');
  return value;
}

export function resetPasswords(input: { studentIds: unknown[]; password?: string; passwords?: string[] }) {
  const values = input.passwords ?? [input.password];
  if (values.length !== input.studentIds.length || (input.passwords && input.password !== undefined)) {
    throw new BadRequestException('Provide one password per student');
  }
  return values.map(studentResetPassword);
}
