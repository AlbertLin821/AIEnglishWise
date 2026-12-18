import { beforeAll, describe, expect, it } from 'vitest';

import type { StaffTree } from './roster-api';
import { StaffTreeView } from './StaffTreePage';
import { ready, render } from './testkit';

beforeAll(() => ready);

const noop = () => undefined;
const person = (id: string, name: string) => ({
  id, name, account: `${id}@example.com`, role: 'TEACHER' as const, speakingEnabled: true, writingEnabled: true,
  disabledAt: null, speakingLocalId: null, writingLocalId: null,
});

describe('StaffTreeView', () => {
  it('shows the admin and the unassigned nodes even when empty', () => {
    const tree: StaffTree = { admins: [], unassigned: [], schools: [] };
    const html = render(<StaffTreeView tree={tree} selectedKey={null} onSelect={noop} />);
    expect(html).toContain('管理員');
    expect(html).toContain('尚未加入學校的老師');
    expect(html).toContain('role="tree"');
  });

  it('lists teachers under their school', () => {
    const tree: StaffTree = {
      admins: [{ ...person('a1', '王管理'), role: 'ADMIN' }],
      unassigned: [person('t9', '新來的')],
      schools: [{ id: 's1', name: '高雄高中', teachers: [person('t1', '林')] }],
    };
    const html = render(<StaffTreeView tree={tree} selectedKey={null} onSelect={noop} />);
    expect(html).toContain('王管理');
    expect(html).toContain('新來的');
    expect(html).toContain('高雄高中');
    expect(html).toContain('林');
  });
});
