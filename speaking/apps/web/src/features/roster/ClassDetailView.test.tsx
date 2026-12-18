import { beforeAll, describe, expect, it } from 'vitest';

import { ClassDetailView } from './ClassDetailView';
import { RosterError, rosterErrorKey, type ClassDetail } from './roster-api';
import { ready, render } from './testkit';

beforeAll(() => ready);

const detail: ClassDetail = {
  id: 'c1',
  name: '模擬一班',
  schoolId: 's1',
  platforms: ['speaking', 'writing'],
  speakingOverride: null,
  writingOverride: null,
  speakingLocalId: null,
  writingLocalId: null,
  teachers: [
    { id: 'lead', name: '王老師', lead: true },
    { id: 'co', name: '林老師', lead: false },
  ],
  students: [],
};

describe('ClassDetailView lead-only controls', () => {
  it('a co-teacher sees no delete, no lead toggle and can only remove themselves', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} viewerId="co" requests={[]} />);
    expect(html).not.toContain('刪除班級');
    expect(html).not.toContain('設為主要');
    expect(html).not.toContain('取消主要');
    expect(html.match(/data-remove-teacher="[a-z]+"/g)).toEqual(['data-remove-teacher="co"']);
    expect(html).toContain('修改班名');
  });

  it('a lead teacher sees delete, lead toggles and remove for every teacher', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} viewerId="lead" requests={[]} />);
    expect(html).toContain('刪除班級');
    expect(html.match(/data-remove-teacher="[a-z]+"/g)).toEqual(['data-remove-teacher="lead"', 'data-remove-teacher="co"']);
  });

  it('an admin sees every control', () => {
    const html = render(<ClassDetailView detail={detail} admin viewerId="admin" requests={[]} />);
    expect(html).toContain('刪除班級');
    expect(html.match(/data-remove-teacher=/g)).toHaveLength(2);
  });

  it('labels the viewer’s own row 離開班級 instead of 移除', () => {
    const html = render(<ClassDetailView detail={detail} admin={false} viewerId="co" requests={[]} />);
    expect(html).toMatch(/data-remove-teacher="co"[^>]*>離開班級</);
  });

  it('maps LEAD_ONLY to its own message', () => {
    expect(rosterErrorKey(new RosterError('x', 403, 'LEAD_ONLY'))).toBe('roster.error.LEAD_ONLY');
  });
});
