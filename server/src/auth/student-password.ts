import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

// Reject the previously published shared password on writes only. Existing logins stay valid.
const retiredDigest = '337ce313895dec263fc259447294747912b36402d47205761bb0f3b7f21e5257';

export function studentPassword(value?: string): string {
  if (typeof value !== 'string' || value !== value.trim() || value.length < 6 || Buffer.byteLength(value) > 72) {
    throw new BadRequestException('Student password requires at least 6 characters and at most 72 UTF-8 bytes, with no edge spaces');
  }
  if (createHash('sha256').update(value.toLowerCase()).digest('hex') === retiredDigest) {
    throw new BadRequestException('Choose a different student password');
  }
  return value;
}

export function individualPasswords(rows: (string | undefined)[], single?: string): string[] {
  if (single !== undefined && (rows.length !== 1 || rows[0] !== undefined)) {
    throw new BadRequestException('Provide a separate password for each student');
  }
  const passwords = rows.map(value => studentPassword(value ?? single));
  if (new Set(passwords).size !== passwords.length) {
    throw new BadRequestException('Provide a different password for each student');
  }
  return passwords;
}

export function resetPasswords(input: { studentIds: unknown[]; password?: string; passwords?: string[] }) {
  if (input.passwords && (input.passwords.length !== input.studentIds.length || input.password !== undefined)) {
    throw new BadRequestException('Provide one password per student');
  }
  return individualPasswords(input.studentIds.map((_, i) => input.passwords?.[i]), input.password);
}
