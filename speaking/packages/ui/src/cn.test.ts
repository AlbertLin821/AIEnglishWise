import { describe, expect, it } from 'vitest';

import { cn } from './lib/cn.js';

describe('cn', () => {
  it('合併字串並忽略空值', () => {
    expect(cn('a', 'b')).toBe('a b');
    expect(cn('a', false, undefined, null, 'b')).toBe('a b');
  });

  it('忽略 0 與空字串', () => {
    expect(cn('a', 0, '', 'b')).toBe('a b');
  });
});
