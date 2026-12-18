import { LOCALES } from '@speakingwise/shared';
import { z } from 'zod';

const blankAsMissing = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    API_PREFIX: z.string().default('api'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL 未設定'),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    QUEUE_PREFIX: z.string().optional(),
    FFPROBE_PATH: z.string().optional(),

    JWT_SECRET: z.string().min(16, 'JWT_SECRET 長度不足 16 個字元'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
    COOKIE_DOMAIN: z.string().optional(),

    // Account center bridge: RS256 public key (PEM, "\n" may be escaped) and the internal push key.
    ACCOUNTS_JWT_PUBLIC_KEY: z.preprocess(blankAsMissing, z.string().optional()),
    ACCOUNTS_INTERNAL_KEY: z.preprocess(blankAsMissing, z.string().min(16, 'ACCOUNTS_INTERNAL_KEY 長度不足 16 個字元').optional()),

    AI_PROVIDER: z.enum(['auto', 'gemini', 'openai']).default('auto'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().optional(),
    OPENAI_TRANSCRIPTION_MODEL: z.string().optional(),
    OPENAI_BASE_URL: z.string().optional(),
    DISCUSSION_MODEL: z.string().optional(),
    OPENAI_TTS_API_KEY: z.string().optional(),
    OPENAI_TTS_BASE_URL: z.string().url().optional(),
    OPENAI_TTS_MODEL: z.string().optional(),
    OPENAI_TTS_VOICE: z.string().optional(),
    GEMINI_TTS_MODEL: z.string().optional(),
    GEMINI_TTS_VOICE: z.string().optional(),
    FISH_AUDIO_API_KEY: z.string().optional(),
    FISH_AUDIO_BASE_URL: z.string().url().optional(),
    FISH_AUDIO_MODEL: z.string().optional(),
    FISH_AUDIO_VOICE_ID: z.string().optional(),
    FISH_AUDIO_VOICES: z.string().optional(),
    NKUST_AI_API_KEY: z.string().optional(),
    NKUST_AI_MODEL: z.string().optional(),
    NKUST_AI_BASE_URL: z.string().url().optional(),
    NKUST_TRANSCRIPTION_MODEL: z.string().optional(),

    S3_ENDPOINT: z.string().default('http://localhost:9000'),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z.string().default('speakingwise-audio'),
    S3_ACCESS_KEY: z.string().default('minioadmin'),
    S3_SECRET_KEY: z.string().default('minioadmin'),
    // 環境變數是字串，SDK 需要真正的 boolean
    S3_FORCE_PATH_STYLE: z.string().optional(),

    DEFAULT_LOCALE: z.enum(LOCALES).default('zh-TW'),
  })
  .transform((raw) => ({
    ...raw,
    JWT_ACCESS_TTL_SECONDS: parseDuration(raw.JWT_ACCESS_TTL),
    S3_FORCE_PATH_STYLE:
      raw.S3_FORCE_PATH_STYLE === undefined ? true : raw.S3_FORCE_PATH_STYLE === 'true',
  }));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`環境變數驗證失敗: ${details}`);
  }

  return result.data;
}

/** 把 '15m' 這類時長換算成秒，讓 JWT 設定可以用數字表達。 */
export function parseDuration(value: string): number {
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(value.trim());
  if (!match) {
    throw new Error(`無法解析時長: ${value}`);
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  return amount * multiplier;
}
