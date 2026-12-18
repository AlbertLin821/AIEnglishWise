import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

type ClassStore = Pick<PrismaService, 'class'>;

export const CLASS_PLATFORM_CLOSED = 'CLASS_PLATFORM_CLOSED';

const closed = () => new ForbiddenException({ code: CLASS_PLATFORM_CLOSED, message: 'Writing is closed for this class' });

/**
 * Closing Writing for a class (account center push, enabled:false) stops new activity in that class.
 * Past attempts and scores stay readable, so only entry points that start or submit something call this,
 * and they call it before any credit is reserved.
 */
export async function assertClassOpen(db: ClassStore, classId: number | null | undefined): Promise<void> {
  if (!classId) return;
  assertLoadedClassOpen(await db.class.findUnique({ where: { id: classId }, select: { platformEnabled: true } }));
}

/** Same rule for a class row the caller already loaded with platformEnabled. */
export function assertLoadedClassOpen(classroom: { platformEnabled?: boolean } | null | undefined): void {
  if (classroom?.platformEnabled === false) throw closed();
}

/** Same rule for several classes at once (assigning an exam to classes). */
export async function assertClassesOpen(db: ClassStore, classIds: number[]): Promise<void> {
  if (!classIds.length) return;
  if (await db.class.count({ where: { id: { in: classIds }, platformEnabled: false } })) throw closed();
}

/**
 * Publishing an exam reaches only the assigned classes that are open now; a closed class is left out of
 * that version (it keeps reading past work). Refuses when every assigned class is closed.
 */
export async function openClassesOrThrow(db: ClassStore, classIds: number[]): Promise<number[]> {
  if (!classIds.length) return [];
  const open = (await db.class.findMany({ where: { id: { in: classIds }, platformEnabled: true }, select: { id: true } })).map(row => row.id);
  if (!open.length) throw closed();
  return open.sort((a, b) => a - b);
}

/** A published version records its classes; empty means a version from before the account center (all assigned classes). */
export function assertPublishedToClass(publishedClassIds: number[] | null | undefined, classId: number): void {
  if (publishedClassIds?.length && !publishedClassIds.includes(classId)) throw closed();
}

/** Same rule for a writing run: the run's class decides. */
export async function assertSessionClassOpen(db: Pick<PrismaService, 'class' | 'examSession'>, sessionId: number): Promise<void> {
  if (!Number.isSafeInteger(sessionId) || sessionId < 1) return;
  const session = await db.examSession.findUnique({ where: { id: sessionId }, select: { classId: true } });
  await assertClassOpen(db, session?.classId);
}

/** Applies assertSessionClassOpen to routes with a :sessionId parameter. Place it after the auth guards. */
@Injectable()
export class SessionClassOpenGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ params?: Record<string, string> }>();
    await assertSessionClassOpen(this.prisma, Number(request.params?.sessionId));
    return true;
  }
}
