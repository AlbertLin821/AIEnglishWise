import { beforeAll, describe, expect, it } from 'vitest';

import { ready, render } from '../roster/testkit';
import { PlatformSwitcher } from './PlatformSwitcher';

beforeAll(() => ready);

const student = (platforms: ('speaking' | 'writing')[], historyPlatforms: ('speaking' | 'writing')[]) => ({
  id: 's1', role: 'STUDENT' as const, name: 'Amy', account: 'KS-1', platforms, historyPlatforms,
});

describe('PlatformSwitcher with read-only history', () => {
  it('lists a history-only platform as an entry marked 僅查看紀錄', () => {
    const html = render(<PlatformSwitcher identity={student(['speaking'], ['writing'])} current="speaking" />);
    expect(html).toContain('Writing');
    expect(html).toContain('僅查看紀錄');
  });

  it('stays hidden with one platform and no history', () => {
    expect(render(<PlatformSwitcher identity={student(['speaking'], [])} current="speaking" />)).toBe('');
  });
});
