import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { json, static as serveStatic, urlencoded, type NextFunction, type Request, type Response } from 'express';
import { join } from 'path';
import { getCorsOrigins } from './cors-origins';

export function configureApp(app: INestApplication): void {
  const http = app.getHttpAdapter().getInstance();
  http.disable?.('x-powered-by');
  http.set?.('trust proxy', 1);

  app.use(json({ limit: '20mb' }));
  app.use(urlencoded({ extended: true, limit: '20mb' }));
  app.use('/api/uploads', serveStatic(join(process.cwd(), 'uploads'), {
    fallthrough: false,
    maxAge: '30d',
  }));
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "img-src 'self' data: https:",
        "font-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self' https: wss:",
      ].join('; '),
    );
    next();
  });

  app.enableCors({
    origin: getCorsOrigins(),
    credentials: true,
  });

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

}
