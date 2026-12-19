import { describe, expect, it } from 'vitest';
import { externalLink, ROSTER_URL } from './rosterLinks';

describe('roster links from the Writing teacher menu', () => {
  it('sends 班級點數 straight to the roster, where admins grant class credits', () => {
    expect(externalLink('credits')).toBe(ROSTER_URL);
  });
  it('sends staff, classes and overview shortcuts to one roster, preserving the Writing menu', () => {
    for (const key of ['classes', 'students', 'teachers', 'credits', 'password-requests']) {
      expect(externalLink(key)).toBe('/speaking/roster?from=writing');
    }
  });
  it('leaves Writing pages inside Writing', () => {
    expect(externalLink('exams')).toBeNull();
  });
});
