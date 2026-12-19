import { beforeAll, describe, expect, it } from 'vitest';

import { classesOf, type FolderClass } from './folders';
import type { TreeSchool, TreeTeacher } from './roster-api';
import { ClassGrid, RosterCrumbs, SchoolGrid, TeacherStrip } from './RosterFolders';
import { ready, render } from './testkit';

beforeAll(() => ready);

const c1 = { id: 'c1', name: '一年一班', platforms: ['speaking' as const, 'writing' as const], studentCount: 2 };
const lin: TreeTeacher = { id: 't-lin', name: '林', account: 'lin@example.test', classes: [c1] };
const wang: TreeTeacher = { id: 't-wang', name: '王', account: 'wang@example.test', classes: [c1] };
const schools: TreeSchool[] = [
  {
    id: 's1', name: '高雄高中', code: 'KS', speakingDefault: true, writingDefault: true,
    teacherCount: 1, classCount: 2, studentCount: 2, unassignedClasses: [{ id: 'c9', name: '孤兒班', platforms: ['speaking'], studentCount: 0 }],
    teachers: [lin],
  },
  {
    id: 's2', name: '台南國中', code: 'TN', speakingDefault: true, writingDefault: false,
    teacherCount: 1, classCount: 1, studentCount: 3, unassignedClasses: [],
    teachers: [{ ...lin, classes: [{ id: 'c2', name: '二年三班', platforms: ['speaking'], studentCount: 3 }] }],
  },
];
const s1 = schools[0]!;
const coTaught: TreeSchool = { ...s1, teachers: [lin, wang] };
const noop = () => undefined;
const href = (schoolId: string, classId: string) => `/roster?school=${schoolId}&class=${classId}`;
const items = (school: TreeSchool, classes: FolderClass[] = classesOf(school)) => classes.map((cls) => ({ school, cls }));
const folder: FolderClass = { id: 'c1', name: '一年一班', studentCount: 2, platforms: ['speaking'], teachers: [{ id: 't-lin', name: '林' }] };

describe('SchoolGrid', () => {
  it('shows one folder per school with its code, classes and students', () => {
    const html = render(<SchoolGrid schools={schools} canManage hrefFor={(id) => `/roster?school=${id}`} onAction={noop} />);
    expect(html.split('data-folder="school:').length - 1).toBe(2);
    expect(html).toContain('href="/roster?school=s1"');
    expect(html).toContain('學校代碼 KS');
    expect(html).toContain('2 班，2 人');
    expect(html).not.toContain('role="tree"');
  });

  it('gives every folder a menu button that names the school', () => {
    const html = render(<SchoolGrid schools={schools} canManage hrefFor={(id) => id} onAction={noop} />);
    expect(html.split('aria-haspopup="menu"').length - 1).toBe(2);
    expect(html).toContain('aria-label="「高雄高中」的操作"');
  });
});

describe('ClassGrid', () => {
  it('shows a co-taught class once, with both teachers', () => {
    const html = render(<ClassGrid items={items(coTaught)} canManage hrefFor={href} onAction={noop} />);
    expect(html.split('data-folder="class:c1"').length - 1).toBe(1);
    expect(html).toContain('林、王');
    expect(html).toContain('href="/roster?school=s1&amp;class=c1"');
    expect(html).toContain('2 人');
  });

  it('marks a class that has no teacher', () => {
    const html = render(<ClassGrid items={items(coTaught)} canManage hrefFor={href} onAction={noop} />);
    const [orphan, taught] = [html.split('data-folder="class:c9"')[1]!.split('data-folder=')[0]!, html.split('data-folder="class:c1"')[1]!];
    expect(orphan).toContain('尚未指派老師');
    expect(taught).not.toContain('尚未指派老師');
  });

  it('names only the first two of five teachers', () => {
    const five = ['甲', '乙', '丙', '丁', '戊'].map((name, i) => ({ id: `t${i}`, name }));
    const html = render(<ClassGrid items={items(s1, [{ ...folder, teachers: five }])} canManage hrefFor={href} onAction={noop} />);
    expect(html).toContain('甲、乙 等 5 位');
    expect(html).not.toContain('丙');
  });

  it('keeps a long name readable through its title', () => {
    const name = '國立高雄科技大學應用英語系一年級甲班暑期密集口說加強班';
    const html = render(<ClassGrid items={items(s1, [{ ...folder, name }])} canManage hrefFor={href} onAction={noop} />);
    expect(html).toContain(`title="${name}"`);
  });

  it('names the school on each folder when asked to', () => {
    const plain = render(<ClassGrid items={items(schools[1]!)} canManage hrefFor={href} onAction={noop} />);
    const shown = render(<ClassGrid items={items(schools[1]!)} canManage hrefFor={href} onAction={noop} showSchool />);
    expect(plain).not.toContain('台南國中');
    expect(shown).toContain('台南國中');
  });
});

describe('RosterCrumbs', () => {
  const steps = [{ label: '學校', to: '/roster' }, { label: '高雄高中', to: '/roster?school=s1' }, { label: '一年一班', to: '/roster?school=s1&class=c1' }];

  it('links every step but the last, which is the current page', () => {
    const html = render(<RosterCrumbs steps={steps} />);
    expect(html).toContain('href="/roster"');
    expect(html).toContain('href="/roster?school=s1"');
    expect(html).not.toContain('class=c1');
    expect(html).toMatch(/aria-current="page"[^>]*>一年一班</);
    expect(html.split('<li').length - 1).toBe(3);
  });

  it('shows a single step as the current page with no link', () => {
    const html = render(<RosterCrumbs steps={steps.slice(0, 1)} />);
    expect(html).not.toContain('<a ');
    expect(html).toMatch(/aria-current="page"[^>]*>學校</);
  });
});

describe('TeacherStrip', () => {
  it('lists each teacher with the number of classes', () => {
    const html = render(<TeacherStrip school={coTaught} canManage onAction={noop} />);
    expect(html).toContain('林');
    expect(html).toContain('王');
    expect(html).toContain('1 班');
    expect(html.split('aria-haspopup="menu"').length - 1).toBe(2);
    expect(html).toContain('開通平台與額度');
    expect(html).toContain('href="/roster?school=s1&amp;staff=t-lin"');
  });

  it('shows the account next to namesakes, and no menu to a teacher', () => {
    const twin: TreeTeacher = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };
    const html = render(<TeacherStrip school={{ ...s1, teachers: [lin, twin] }} canManage={false} onAction={noop} />);
    expect(html).toContain('lin2@example.test');
    expect(html).not.toContain('aria-haspopup="menu"');
    expect(html).not.toContain('開通平台與額度');
    expect(html).not.toContain('staff=t-lin');
  });

  it('gives the whole name as a tooltip, for when the block cuts it short', () => {
    const twin: TreeTeacher = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };
    const html = render(<TeacherStrip school={{ ...s1, teachers: [lin, twin] }} canManage onAction={noop} />);
    expect(html).toContain('title="林（lin2@example.test）"');
    expect(html).toContain('title="林（lin@example.test）"');
  });

  it('keeps namesakes distinct in filtered results, even when they have no class, and preserves the writing menu', () => {
    const twin: TreeTeacher = { id: 't-lin-2', name: '林', account: 'lin2@example.test', classes: [] };
    const html = render(<TeacherStrip school={{ ...s1, teachers: [lin, twin] }} teachers={[twin]} canManage onAction={noop} />, '/roster?from=writing');
    expect(html).toContain('title="林（lin2@example.test）"');
    expect(html).not.toContain('lin@example.test');
    expect(html).toContain('href="/roster?from=writing&amp;school=s1&amp;staff=t-lin-2"');
  });

  it('says so when the school has no teachers', () => {
    expect(render(<TeacherStrip school={{ ...s1, teachers: [] }} canManage onAction={noop} />)).toContain('這所學校還沒有老師');
  });
});
