import 'reflect-metadata';

import { config as loadEnv } from 'dotenv';

loadEnv();

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  const apiPrefix = config.get<string>('API_PREFIX', 'api');
  app.setGlobalPrefix(apiPrefix);
  app.enableCors({ origin: config.get<string>('CORS_ORIGIN'), credentials: true });

  const port = config.get<number>('PORT', 3010);
  await app.listen(port);
  new Logger('Bootstrap').log(`Accounts API listening on http://localhost:${port}/${apiPrefix}`);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
