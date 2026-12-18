import { expect, it } from 'vitest';
import { parseRoster } from './StudentManager.js';

it('imports ID-based rosters for both subjects and keeps existing speaking email conventions', () => {
  const rows = [['學校', '帳號', '姓名'], ['School', 'S00123', 'Alex'], ['School', '000123', 'Kim']];
  for (const speaking of [true, false]) {
    expect(parseRoster(rows, speaking).map(row => row.account)).toEqual(['S00123', '000123']);
  }
  expect(parseRoster([['School', 'Alex@Example.org', 'Alex']], true)[0]?.account).toBe('alex@example.org');
  expect(() => parseRoster([...rows, rows[1]!], true)).toThrow();
});
