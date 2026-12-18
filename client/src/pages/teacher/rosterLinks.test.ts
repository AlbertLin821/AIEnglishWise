import { describe, expect, it } from 'vitest';
import { externalLink, ROSTER_URL, STAFF_URL } from './rosterLinks';

describe('roster links from the Writing teacher menu', () => {
  it('sends 班級點數 straight to the roster, where admins grant class credits', () => {
    expect(externalLink('credits')).toBe(ROSTER_URL);
  });
  it('keeps classes and accounts on the roster pages', () => {
    expect(externalLink('classes')).toBe(ROSTER_URL);
    expect(externalLink('teachers')).toBe(STAFF_URL);
  });
  it('leaves Writing pages inside Writing', () => {
    expect(externalLink('exams')).toBeNull();
  });
});
