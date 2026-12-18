import { describe, expect, it } from 'vitest';

import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://localhost:5432/accounts',
    ACCOUNTS_JWT_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
    ACCOUNTS_JWT_PUBLIC_KEY: '-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----',
    ACCOUNTS_INTERNAL_KEY: 'k'.repeat(32),
  };

  it('accepts a full set and fills defaults', () => {
    const env = validateEnv(base);

    expect(env.PORT).toBe(3010);
    expect(env.API_PREFIX).toBe('api');
    expect(env.SPEAKING_INTERNAL_URL).toBe('http://speaking-api:3002/api');
    expect(env.WRITING_INTERNAL_URL).toBe('http://writing-api:3000/api');
  });

  it('rejects a missing ACCOUNTS_INTERNAL_KEY', () => {
    const { ACCOUNTS_INTERNAL_KEY: _omit, ...rest } = base;

    expect(() => validateEnv(rest)).toThrow(/ACCOUNTS_INTERNAL_KEY/);
  });

  it('rejects an ACCOUNTS_INTERNAL_KEY shorter than 32 chars', () => {
    expect(() => validateEnv({ ...base, ACCOUNTS_INTERNAL_KEY: 'k'.repeat(31) })).toThrow(
      /ACCOUNTS_INTERNAL_KEY/,
    );
  });
});
