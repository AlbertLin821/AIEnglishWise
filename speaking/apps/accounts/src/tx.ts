import { conflict } from './http-errors.js';
import type { PrismaService } from './prisma/prisma.service.js';
import type { Db } from './sync/outbox.js';

const prismaCode = (error: unknown): string | undefined => (error as { code?: string } | null)?.code;

/**
 * Runs rule checks and writes as one Serializable transaction, so concurrent admin actions
 * cannot both pass a check that only one of them may satisfy. A serialization failure
 * (P2034) is retried once, then reported as 409 CONFLICT_RETRY.
 */
export async function serializable<T>(db: PrismaService, fn: (tx: Db) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(fn, { isolationLevel: 'Serializable', timeout: 60_000 });
    } catch (error) {
      if (prismaCode(error) !== 'P2034') throw error;
      if (attempt >= 1) throw conflict('CONFLICT_RETRY');
    }
  }
}

/** Turns a unique-constraint race (P2002) into a 409 with the given code. */
export async function uniqueOr409<T>(code: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (prismaCode(error) === 'P2002') throw conflict(code);
    throw error;
  }
}
