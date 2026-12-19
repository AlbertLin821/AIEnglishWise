import { describe, expect, it } from 'vitest';

import { hostPlatform, writingMenuTarget } from './managementNav';

describe('hostPlatform', () => {
  const both = ['speaking', 'writing'] as const;

  it('keeps the roster pages in Writing for someone who came from Writing', () => {
    expect(hostPlatform('/roster', '?from=writing', both)).toBe('writing');
    expect(hostPlatform('/roster/staff', '?from=writing', both)).toBe('writing');
  });

  it('keeps the roster pages in Speaking otherwise', () => {
    expect(hostPlatform('/roster', '', both)).toBe('speaking');
    expect(hostPlatform('/roster/staff', '?from=speaking', both)).toBe('speaking');
  });

  it('does not turn other Speaking pages into Writing', () => {
    expect(hostPlatform('/teaching', '?from=writing', both)).toBe('speaking');
    expect(hostPlatform('/account-security', '?from=writing', both)).toBe('speaking');
  });

  it('stays Speaking for an account without Writing', () => {
    expect(hostPlatform('/roster', '?from=writing', ['speaking'])).toBe('speaking');
  });
  it('keeps the Writing workspace for staff with no Speaking profile', () => {
    expect(hostPlatform('/roster/', '?school=s1&staff=t1', ['writing'])).toBe('writing');
    expect(hostPlatform('/roster/staff', '', ['writing'])).toBe('writing');
    expect(hostPlatform('/teaching', '', ['writing'])).toBe('speaking');
  });
});

describe('writingMenuTarget', () => {
  it('keeps the shared roster pages in this app and marks them as opened from Writing', () => {
    for (const key of ['classes', 'teachers', 'students', 'credits', 'password-requests']) {
      expect(writingMenuTarget(key)).toEqual({ to: '/roster?from=writing', internal: true });
    }
  });

  it('sends every other item to its Writing page', () => {
    for (const key of ['overview', 'exams', 'questions', 'publications', 'results', 'outcomes', 'system', 'ai-queue', 'cheat']) {
      expect(writingMenuTarget(key)).toEqual({ to: '/teacher/' + key, internal: false });
    }
  });
});
