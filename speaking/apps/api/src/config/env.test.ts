import { describe, expect, it } from 'vitest';

import { parseDuration, validateEnv } from './env.js';

describe('parseDuration', () => {
  it('換算常見單位', () => {
    expect(parseDuration('30s')).toBe(30);
    expect(parseDuration('15m')).toBe(900);
    expect(parseDuration('2h')).toBe(7200);
    expect(parseDuration('1d')).toBe(86400);
  });

  it('無法解析時丟出錯誤', () => {
    expect(() => parseDuration('later')).toThrow();
  });
});

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost:5432/test',
    JWT_SECRET: 'a-secret-that-is-long-enough',
  };

  it('補上預設值與 TTL 秒數', () => {
    const env = validateEnv(base);

    expect(env.PORT).toBe(3000);
    expect(env.DEFAULT_LOCALE).toBe('zh-TW');
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('缺少必要變數時擋下', () => {
    expect(() => validateEnv({ JWT_SECRET: base.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('JWT_SECRET 太短時擋下', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow();
  });
});
