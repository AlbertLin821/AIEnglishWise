import { UnauthorizedException } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service';
import type { AccessClaims } from './identity-token';

/** What request.user holds on Writing: the existing { id, email, role, type } shape plus readOnly. */
export type IdentityUser = {
  id: number;
  email?: string;
  role: 'admin' | 'teacher' | 'student';
  type?: 'student';
  readOnly: boolean;
};

type Bridge = { identityAuthVersion: number; platformEnabled: boolean; platformReadOnly: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BRIDGE = { identityAuthVersion: true, platformEnabled: true, platformReadOnly: true } as const;

const expired = () => new UnauthorizedException('登入已失效，請重新登入');
const current = (row: Bridge, claims: AccessClaims) => claims.av === row.identityAuthVersion && (row.platformEnabled || row.platformReadOnly);
const readOnly = (row: Bridge) => row.platformReadOnly && !row.platformEnabled;

/**
 * Maps verified account-center claims to the local Teacher or Student row through identityId.
 * A token issued before a password change or disable (stale `av`) is refused even with a valid signature.
 */
export async function resolveIdentityUser(db: Pick<PrismaService, 'teacher' | 'student'>, claims: AccessClaims): Promise<IdentityUser> {
  if (typeof claims?.sub !== 'string' || !UUID.test(claims.sub) || !Number.isInteger(claims.av) || claims.av < 0 || !['ADMIN', 'TEACHER', 'STUDENT'].includes(claims.role)) {
    throw new UnauthorizedException('登入憑證格式錯誤');
  }
  if (claims.role === 'STUDENT') {
    const student = await db.student.findUnique({ where: { identityId: claims.sub }, select: { id: true, deletedAt: true, ...BRIDGE } });
    if (!student || student.deletedAt || !current(student, claims)) throw expired();
    return { id: student.id, role: 'student', type: 'student', readOnly: readOnly(student) };
  }
  const teacher = await db.teacher.findUnique({ where: { identityId: claims.sub }, select: { id: true, email: true, role: true, ...BRIDGE } });
  if (!teacher || !current(teacher, claims)) throw expired();
  if (teacher.role !== 'admin' && teacher.role !== 'teacher') throw new UnauthorizedException('帳號角色尚未啟用');
  return { id: teacher.id, email: teacher.email, role: teacher.role, readOnly: readOnly(teacher) };
}
