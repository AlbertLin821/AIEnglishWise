import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { classPlatforms, type Actor, type Platform } from '../access/rules.js';
import { conflict, forbidden, isUuid, notFound, parseInput, passwordSchema } from '../http-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { enqueueIdentity } from '../sync/outbox.js';
import { serializable, uniqueOr409 } from '../tx.js';

const BCRYPT_COST = 12;

export interface Staff {
  id: string;
  name: string;
  account: string;
  role: 'ADMIN' | 'TEACHER';
  speakingEnabled: boolean;
  writingEnabled: boolean;
  disabledAt: Date | null;
  /** Ids of the linked user rows on each platform, null until the first push links them. */
  speakingLocalId: string | null;
  writingLocalId: string | null;
}

export interface StaffTree {
  admins: Staff[];
  unassigned: Staff[];
  schools: { id: string; name: string; teachers: Staff[] }[];
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  password: passwordSchema(8),
  role: z.enum(['ADMIN', 'TEACHER']),
  speakingEnabled: z.boolean(),
  writingEnabled: z.boolean(),
  schoolIds: z.array(z.string()).max(200).default([]),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  role: z.enum(['ADMIN', 'TEACHER']).optional(),
  speakingEnabled: z.boolean().optional(),
  writingEnabled: z.boolean().optional(),
  disabled: z.boolean().optional(),
});

type StaffRow = {
  id: string;
  name: string;
  account: string;
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  speakingEnabled: boolean;
  writingEnabled: boolean;
  disabledAt: Date | null;
  platformLinks: { platform: string; localId: string }[];
};

const toStaff = (row: StaffRow): Staff => ({
  id: row.id,
  name: row.name,
  account: row.account,
  role: row.role as 'ADMIN' | 'TEACHER',
  speakingEnabled: row.speakingEnabled,
  writingEnabled: row.writingEnabled,
  disabledAt: row.disabledAt,
  speakingLocalId: row.platformLinks.find((l) => l.platform === 'speaking')?.localId ?? null,
  writingLocalId: row.platformLinks.find((l) => l.platform === 'writing')?.localId ?? null,
});

@Injectable()
export class StaffService {
  constructor(private readonly db: PrismaService) {}

  async tree(): Promise<StaffTree> {
    const [staff, schools] = await Promise.all([
      this.db.identity.findMany({
        where: { role: { in: ['ADMIN', 'TEACHER'] } },
        orderBy: [{ name: 'asc' }, { account: 'asc' }],
        include: { platformLinks: true, schoolTeachers: { select: { schoolId: true } } },
      }),
      this.db.school.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    ]);
    return {
      admins: staff.filter((s) => s.role === 'ADMIN').map(toStaff),
      unassigned: staff.filter((s) => s.role === 'TEACHER' && !s.schoolTeachers.length).map(toStaff),
      schools: schools.map((school) => ({
        id: school.id,
        name: school.name,
        teachers: staff.filter((s) => s.role === 'TEACHER' && s.schoolTeachers.some((st) => st.schoolId === school.id)).map(toStaff),
      })),
    };
  }

  async create(_actor: Actor, input: unknown): Promise<Staff> {
    const data = parseInput(createSchema, input);
    const account = data.email;
    const [taken, alias] = await Promise.all([
      this.db.identity.findFirst({ where: { account: { equals: account, mode: 'insensitive' } }, select: { id: true } }),
      this.db.accountAlias.findFirst({ where: { account: { equals: account, mode: 'insensitive' } }, select: { account: true } }),
    ]);
    if (taken || alias) throw conflict('ACCOUNT_TAKEN');
    const schoolIds = data.role === 'TEACHER' ? [...new Set(data.schoolIds)] : [];
    if (schoolIds.some((id) => !isUuid(id)) || (await this.db.school.count({ where: { id: { in: schoolIds } } })) !== schoolIds.length) throw notFound();
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);
    const id = await uniqueOr409('ACCOUNT_TAKEN', () => this.db.$transaction(async (tx) => {
      const created = await tx.identity.create({
        data: {
          role: data.role,
          account,
          name: data.name,
          passwordHash,
          speakingEnabled: data.speakingEnabled,
          writingEnabled: data.writingEnabled,
          schoolTeachers: { create: schoolIds.map((schoolId) => ({ schoolId })) },
        },
      });
      await enqueueIdentity(tx, created.id);
      return created.id;
    }));
    return this.one(id);
  }

  async update(actor: Actor, id: string, input: unknown): Promise<Staff> {
    if (!isUuid(id)) throw notFound();
    const data = parseInput(updateSchema, input);
    await serializable(this.db, async (tx) => {
      const current = await tx.identity.findFirst({ where: { id, role: { in: ['ADMIN', 'TEACHER'] } } });
      if (!current) throw notFound();
      if (id === actor.id && (data.disabled === true || (data.role && data.role !== current.role))) throw forbidden('CANNOT_MODIFY_SELF');

      const turnedOff: Platform[] = [];
      if (data.speakingEnabled === false && current.speakingEnabled) turnedOff.push('speaking');
      if (data.writingEnabled === false && current.writingEnabled) turnedOff.push('writing');
      if (turnedOff.length) {
        const classes = await tx.rosterClass.findMany({
          where: { deletedAt: null, teachers: { some: { teacherId: id } } },
          include: { school: true },
        });
        const inUse = classes.filter((c) => classPlatforms(c, c.school).some((p) => turnedOff.includes(p))).map((c) => c.id);
        if (inUse.length) throw forbidden('TEACHER_PLATFORM_IN_USE', { classIds: inUse });
      }

      const disabling = data.disabled === true && !current.disabledAt;
      await tx.identity.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.role !== undefined ? { role: data.role } : {}),
          ...(data.speakingEnabled !== undefined ? { speakingEnabled: data.speakingEnabled } : {}),
          ...(data.writingEnabled !== undefined ? { writingEnabled: data.writingEnabled } : {}),
          ...(data.disabled === undefined ? {} : { disabledAt: data.disabled ? (current.disabledAt ?? new Date()) : null }),
          ...(disabling ? { authVersion: { increment: 1 } } : {}),
        },
      });
      if (disabling) await tx.refreshToken.updateMany({ where: { identityId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await enqueueIdentity(tx, id);
    });
    return this.one(id);
  }

  private async one(id: string): Promise<Staff> {
    return toStaff(await this.db.identity.findUniqueOrThrow({ where: { id }, include: { platformLinks: true } }));
  }
}
