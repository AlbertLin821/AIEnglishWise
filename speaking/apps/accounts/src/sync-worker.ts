import 'reflect-metadata';

import { setTimeout as delay } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { PrismaService } from './prisma/prisma.service.js';
import { HttpPlatformClient } from './sync/platform-client.js';
import { PusherService } from './sync/pusher.js';

async function main() {
  const config = new ConfigService(z.object({
    DATABASE_URL: z.string().min(1),
    ACCOUNTS_INTERNAL_KEY: z.string().min(32),
    SPEAKING_INTERNAL_URL: z.string().url(),
    WRITING_INTERNAL_URL: z.string().url(),
  }).parse(process.env));
  const db = new PrismaService();
  const client = new HttpPlatformClient(config);
  const pusher = new PusherService(db, client, config);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  await db.$connect();
  try {
    console.log('Roster sync worker ready');
    while (!stopping) {
      const { done, failed } = await pusher.runPusher(client, new Date());
      if (done || failed) console.log('Roster sync batch', { done, failed });
      if (!stopping) await delay(5000);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch(() => {
  console.error('Roster sync worker stopped unexpectedly');
  process.exitCode = 1;
});
