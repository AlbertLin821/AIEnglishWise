import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { classPlatforms, type Platform } from '../access/rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { identityView, type Db } from './outbox.js';
import { PLATFORM_CLIENT, type ClassPush, type IdentityPush, type PlatformClient } from './platform-client.js';

const BATCH = 50;
const LOOP_MS = 5000;

export function backoffSeconds(attempts: number): number {
  return Math.min(2 ** attempts, 300);
}

@Injectable()
export class PusherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PusherService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: PrismaService,
    @Inject(PLATFORM_CLIENT) private readonly client: PlatformClient,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (!this.config.get<boolean>('SYNC_LOOP_ENABLED', true)) return;
    this.timer = setInterval(() => void this.tick(), LOOP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.runPusher(this.client, new Date());
    } catch (error) {
      this.logger.warn(`sync loop failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  /** Processes every due job once. Never throws for a single job's failure. */
  async runPusher(client: PlatformClient, now: Date): Promise<{ done: number; failed: number }> {
    const jobs = await this.db.syncJob.findMany({
      where: { doneAt: null, nextAttemptAt: { lte: now } },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    let done = 0;
    let failed = 0;
    for (const job of jobs) {
      const platform = job.platform as Platform;
      try {
        if (job.kind === 'identity') await this.pushIdentity(client, platform, job.refId);
        else await this.pushClass(client, platform, job.refId);
        // If an enqueue reset nextAttemptAt while we were pushing, newer changes may be
        // unsent: leave the job pending instead of marking it done.
        await this.db.syncJob.updateMany({
          where: { id: job.id, doneAt: null, nextAttemptAt: job.nextAttemptAt },
          data: { doneAt: now, lastError: null },
        });
        done++;
      } catch (error) {
        failed++;
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        const attempts = job.attempts + 1;
        await this.db.syncJob.update({
          where: { id: job.id },
          data: { attempts, lastError: message, nextAttemptAt: new Date(now.getTime() + backoffSeconds(attempts) * 1000) },
        });
        this.logger.warn(`sync ${job.platform}/${job.kind}/${job.refId} failed (attempt ${attempts}): ${message}`);
      }
    }
    return { done, failed };
  }

  async buildIdentityPush(db: Db, platform: Platform, identityId: string): Promise<IdentityPush | null> {
    const view = await identityView(db, identityId);
    if (!view) return null;
    const { identity } = view;
    return {
      role: identity.role,
      account: identity.account,
      name: identity.name,
      authVersion: identity.authVersion,
      enabled: view.enabled.includes(platform),
      readOnly: view.readOnly.includes(platform),
      disabled: !!identity.disabledAt,
    };
  }

  private async pushIdentity(client: PlatformClient, platform: Platform, identityId: string): Promise<void> {
    const body = await this.buildIdentityPush(this.db, platform, identityId);
    if (!body) return; // identity no longer exists, nothing to push
    const { localId } = await client.putIdentity(platform, identityId, body);
    await this.db.platformLink.upsert({
      where: { identityId_platform: { identityId, platform } },
      create: { identityId, platform, localId },
      update: { localId },
    });
  }

  private async pushClass(client: PlatformClient, platform: Platform, classId: string): Promise<void> {
    const cls = await this.db.rosterClass.findUnique({
      where: { id: classId },
      include: { school: true, teachers: true, students: { where: { removedAt: null }, include: { student: { select: { schoolId: true } } } } },
    });
    if (!cls) return;
    const enabled = !cls.deletedAt && classPlatforms(cls, cls.school).includes(platform);

    const referenced = [...new Set([...cls.teachers.map((t) => t.teacherId), ...cls.students.map((s) => s.studentId)])];
    const links = await this.db.platformLink.findMany({ where: { platform, identityId: { in: referenced } } });
    const linked = new Set(links.map((l) => l.identityId));

    // A class the platform should not run must not create accounts there: only reference
    // identities the platform already knows. An enabled class pushes missing ones first.
    if (enabled) {
      for (const identityId of referenced.filter((id) => !linked.has(id))) {
        await this.pushIdentity(client, platform, identityId);
        linked.add(identityId);
      }
    }

    const preserveSchoolFor = cls.students
      .filter((s) => linked.has(s.studentId) && s.student.schoolId !== cls.schoolId)
      .map((s) => s.studentId);
    const body: ClassPush = {
      name: cls.name,
      schoolName: cls.school.name,
      enabled,
      teachers: cls.teachers.filter((t) => linked.has(t.teacherId)).map((t) => ({ identityId: t.teacherId, lead: t.lead })),
      studentIds: cls.students.map((s) => s.studentId).filter((id) => linked.has(id)),
      ...(preserveSchoolFor.length ? { preserveSchoolFor } : {}),
    };
    const { localId } = await client.putClass(platform, classId, body);
    // null: a closed class the platform never had, so there is no class id to remember.
    if (localId === null) return;
    await this.db.classPlatformLink.upsert({
      where: { classId_platform: { classId, platform } },
      create: { classId, platform, localId },
      update: { localId },
    });
  }
}
