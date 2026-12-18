import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3010),
  API_PREFIX: z.string().default('api'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // PEM with "\n" escaped so a key fits on one env line.
  ACCOUNTS_JWT_PRIVATE_KEY: z.string().min(1, 'ACCOUNTS_JWT_PRIVATE_KEY is required'),
  ACCOUNTS_JWT_PUBLIC_KEY: z.string().min(1, 'ACCOUNTS_JWT_PUBLIC_KEY is required'),
  ACCOUNTS_INTERNAL_KEY: z.string().min(32, 'ACCOUNTS_INTERNAL_KEY must be at least 32 characters'),

  SPEAKING_INTERNAL_URL: z.string().default('http://speaking-api:3002/api'),
  WRITING_INTERNAL_URL: z.string().default('http://writing-api:3000/api'),

  // Staff forgot-password mail. All optional: without SMTP_USER and SMTP_PASS the code is not sent.
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: z
    .string()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM_EMAIL: z.string().optional(),

  SYNC_LOOP_ENABLED: z
    .string()
    .default('true')
    .transform((v) => !['false', '0', 'off'].includes(v.toLowerCase())),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${details}`);
  }

  return result.data;
}
