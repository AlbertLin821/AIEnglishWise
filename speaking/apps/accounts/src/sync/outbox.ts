import { classPlatforms, historyPlatforms, platformAccess, type Platform } from '../access/rules.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Works with both PrismaService and the client handed to a `$transaction` callback. */
export type Db = Prisma.TransactionClient;

export const PLATFORMS: Platform[] = ['speaking', 'writing'];

async function enqueue(tx: Db, platform: Platform, kind: 'identity' | 'class', refId: string, now: Date) {
  const pending = await tx.syncJob.findFirst({ where: { platform, kind, refId, doneAt: null } });
  if (pending) {
    // Coalesce: payloads are built at push time, so one pending job covers every change so far.
    await tx.syncJob.update({ where: { id: pending.id }, data: { nextAttemptAt: now } });
    return;
  }
  await tx.syncJob.create({ data: { platform, kind, refId, nextAttemptAt: now } });
}

export interface IdentityView {
  identity: NonNullable<Awaited<ReturnType<typeof loadIdentity>>>;
  enabled: Platform[];
  readOnly: Platform[];
  linked: Platform[];
}

function loadIdentity(db: Db, identityId: string) {
  return db.identity.findUnique({
    where: { id: identityId },
    include: {
      platformLinks: true,
      classStudents: { include: { class: { include: { school: true } } } },
    },
  });
}

/** Current access, read-only history and existing links of one identity. */
export async function identityView(db: Db, identityId: string): Promise<IdentityView | null> {
  const identity = await loadIdentity(db, identityId);
  if (!identity) return null;
  const withPlatforms = (cs: (typeof identity.classStudents)[number]) => ({
    platforms: classPlatforms(cs.class, cs.class.school),
  });
  const activeClasses = identity.classStudents.filter((cs) => !cs.removedAt && !cs.class.deletedAt).map(withPlatforms);
  const linked = identity.platformLinks.map((l) => l.platform as Platform);
  return {
    identity,
    enabled: platformAccess(identity, activeClasses),
    readOnly: historyPlatforms(identity, activeClasses, linked),
    linked,
  };
}

/** Every platform the identity can or could use, including ones it only has a link on. */
export async function enqueueIdentity(tx: Db, identityId: string, now = new Date()): Promise<void> {
  const view = await identityView(tx, identityId);
  if (!view) return;
  const targets = new Set<Platform>([...view.enabled, ...view.readOnly, ...view.linked]);
  for (const platform of PLATFORMS.filter((p) => targets.has(p))) {
    await enqueue(tx, platform, 'identity', identityId, now);
  }
}

/** Both platforms always, so a platform the class no longer uses is told `enabled: false`. */
export async function enqueueClass(tx: Db, classId: string, now = new Date()): Promise<void> {
  for (const platform of PLATFORMS) await enqueue(tx, platform, 'class', classId, now);
}

export async function enqueueAll(tx: Db, now = new Date()): Promise<{ identities: number; classes: number }> {
  const [identities, classes] = await Promise.all([
    tx.identity.findMany({ select: { id: true } }),
    tx.rosterClass.findMany({ select: { id: true } }),
  ]);
  for (const { id } of identities) await enqueueIdentity(tx, id, now);
  for (const { id } of classes) await enqueueClass(tx, id, now);
  return { identities: identities.length, classes: classes.length };
}
