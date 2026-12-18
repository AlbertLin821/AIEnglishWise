import { beforeAll, describe, expect, it } from 'vitest';

import { AssignTeacherDialog } from './AssignTeacherDialog';
import { ready, render } from './testkit';

beforeAll(() => ready);

const noop = () => undefined;
const teacher = { id: 't1', name: '陳', speakingEnabled: false, writingEnabled: true };
const props = { open: true, teacher, missing: ['speaking' as const], busy: false, onEnableAndAssign: noop, onClose: noop };

describe('AssignTeacherDialog on TEACHER_PLATFORM_MISSING', () => {
  it('offers an admin to enable the missing platform and assign', () => {
    const html = render(<AssignTeacherDialog {...props} admin />);
    expect(html).toContain('這位老師只開通了寫作');
    expect(html).toContain('幫他加開口說並指派');
  });

  it('tells a teacher to contact an admin', () => {
    const html = render(<AssignTeacherDialog {...props} admin={false} />);
    expect(html).toContain('這位老師只開通了寫作');
    expect(html).toContain('請聯絡管理員開通');
    expect(html).not.toContain('幫他加開');
  });
});
