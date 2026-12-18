import { beforeAll, describe, expect, it } from 'vitest';

import { ClassDetailView } from './ClassDetailView';
import type { ClassDetail, TreeSchool } from './roster-api';
import { RosterTree } from './RosterTree';
import { ready, render } from './testkit';

beforeAll(() => ready);

const lin = { id: 't-lin', name: '林' };
const schools: TreeSchool[] = [
  {
    id: 's1', name: '高雄高中', code: 'KS', speakingDefault: true, writingDefault: true,
    teacherCount: 1, classCount: 2, studentCount: 2, unassignedClasses: [{ id: 'c9', name: '孤兒班', platforms: ['speaking'], studentCount: 0 }],
    teachers: [{ ...lin, classes: [{ id: 'c1', name: '一年一班', platforms: ['speaking', 'writing'], studentCount: 2 }] }],
  },
  {
    id: 's2', name: '台南國中', code: 'TN', speakingDefault: true, writingDefault: false,
    teacherCount: 1, classCount: 1, studentCount: 3, unassignedClasses: [],
    teachers: [{ ...lin, classes: [{ id: 'c2', name: '二年三班', platforms: ['speaking'], studentCount: 3 }] }],
  },
];
const noop = () => undefined;

describe('RosterTree', () => {
  it('lists teacher 林 under both schools with the right class each', () => {
    const html = render(<RosterTree schools={schools} selectedKey={null} canCreateSchool={false} onSelect={noop} onCreateSchool={noop} />);
    const [first, second] = html.split('data-node="school:').slice(1);
    expect(first).toContain('林');
    expect(first).toContain('一年一班');
    expect(first).not.toContain('二年三班');
    expect(second).toContain('林');
    expect(second).toContain('二年三班');
    expect(second).not.toContain('一年一班');
    expect(html).toContain('role="tree"');
    expect(html).toContain('aria-expanded="true"');
  });

  it('groups classes without a teacher under 尚未指派老師 in the right school', () => {
    const html = render(<RosterTree schools={schools} selectedKey={null} canCreateSchool onSelect={noop} onCreateSchool={noop} />);
    const [first, second] = html.split('data-node="school:').slice(1);
    expect(first).toContain('尚未指派老師');
    expect(first).toContain('孤兒班');
    expect(second).not.toContain('尚未指派老師');
  });

  it('only admins get the add school button', () => {
    const base = { schools, selectedKey: null, onSelect: noop, onCreateSchool: noop };
    expect(render(<RosterTree {...base} canCreateSchool={false} />)).not.toContain('新增學校');
    expect(render(<RosterTree {...base} canCreateSchool />)).toContain('新增學校');
  });
});

const detail: ClassDetail = {
  id: 'c1', name: '一年一班', schoolId: 's1', platforms: ['speaking', 'writing'],
  speakingOverride: null, writingOverride: null, speakingLocalId: null, writingLocalId: null,
  teachers: [{ id: 't-lin', name: '林', lead: true }],
  students: [{ id: 'u1', account: 'KS-1301', name: '王小明', platforms: ['speaking', 'writing'] }],
};

describe('ClassDetailView', () => {
  it('shows read-only platform chips to a teacher', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} requests={[]} />);
    expect(html).toContain('data-chip="speaking"');
    expect(html).toContain('data-chip="writing"');
    expect(html).not.toContain('<select');
    expect(html).toContain('KS-1301');
    expect(html).toContain('匯入學生名單');
  });

  it('lets a teacher add a co-teacher when the action is provided', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} requests={[]} actions={{ addTeacher: noop }} />);
    expect(html).toContain('加入協同老師');
  });

  it('lets an admin edit the platforms', () => {
    const html = render(<ClassDetailView detail={detail} admin requests={[]} />);
    expect(html).toContain('<select');
  });

  it('shows an empty student state', () => {
    const html = render(<ClassDetailView detail={{ ...detail, students: [] }} admin={false} requests={[]} />);
    expect(html).toContain('這個班級還沒有學生');
  });
});
