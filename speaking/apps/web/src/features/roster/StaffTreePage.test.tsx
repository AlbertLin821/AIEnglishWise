import { beforeAll, describe, expect, it } from 'vitest';

import type { StaffTree } from './roster-api';
import { staffResults, StaffTreeView } from './StaffTreePage';
import { ready, render } from './testkit';

beforeAll(() => ready);

const noop = () => undefined;
const person = (id: string, name: string) => ({
  id, name, account: `${id}@example.com`, role: 'TEACHER' as const, speakingEnabled: true, writingEnabled: true,
  disabledAt: null, speakingLocalId: null, writingLocalId: null,
});

describe('StaffTreeView', () => {
  it('skips empty groups in the shared search results', () => {
    const tree: StaffTree = { admins: [], unassigned: [], schools: [] };
    expect(staffResults(tree, '')).toBeNull();
  });

  it('finds teachers across schools by name or account without listing them twice on the landing page', () => {
    const teacher = person('t1', '林');
    const tree: StaffTree = {
      admins: [{ ...person('a1', '王管理'), role: 'ADMIN' }],
      unassigned: [person('t9', '新來的')],
      schools: [
        { id: 's1', name: '高雄高中', teachers: [teacher, person('t2', '林')] },
        { id: 's2', name: '台南高中', teachers: [teacher] },
      ],
    };
    expect(staffResults(tree, ' ')?.schools).toEqual([]);
    expect(staffResults(tree, ' 林 ')?.schools[0]?.teachers).toHaveLength(2);
    expect(staffResults(tree, ' T1@EXAMPLE ')?.schools.map((s) => s.teachers)).toEqual([[teacher], [teacher]]);
    expect(staffResults(tree, '來')?.unassigned).toEqual(tree.unassigned);
    expect(staffResults(tree, 'nobody')).toBeNull();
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
    expect(html).toContain('t1@example.com');
    expect(html).toContain('管理員');
    expect(html).toContain('尚未加入學校的老師');
    expect(html).toContain('role="tree"');
  });
});
