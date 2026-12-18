import { ForbiddenException } from '@nestjs/common';

type ClassStore = { speakingClass: { findUnique(args: { where: { id: string }; select: { platformEnabled: true } }): Promise<{ platformEnabled: boolean } | null> } };

export const CLASS_PLATFORM_CLOSED = 'CLASS_PLATFORM_CLOSED';

/**
 * Closing Speaking for a class (account center push, enabled:false) stops new activity in that class.
 * Past attempts and results stay readable, so only entry points that start something call this.
 */
export async function assertClassOpen(db: ClassStore, classId: string | null | undefined): Promise<void> {
  if (!classId) return;
  const classroom = await db.speakingClass.findUnique({ where: { id: classId }, select: { platformEnabled: true } });
  if (classroom && !classroom.platformEnabled) {
    throw new ForbiddenException({ code: CLASS_PLATFORM_CLOSED, message: 'Speaking is closed for this class' });
  }
}
