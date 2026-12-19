import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AccountIdentity } from '../lib/accounts';
import { AuthRoute } from './AuthRoute';

const session = vi.hoisted(() => ({
  status: 'authenticated',
  identity: null as AccountIdentity | null,
  user: null,
}));
vi.mock('../lib/session', () => ({ useSession: (select: (s: typeof session) => unknown) => select(session) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function renderRoute(path: string, role: AccountIdentity['role'], platforms: AccountIdentity['platforms'] = ['writing']) {
  session.identity = { id: 'id', role, account: 'user', name: 'User', platforms };
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AuthRoute><main><Outlet /></main></AuthRoute>}>
          <Route path="*" element={<span>Target</span>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Writing-only accounts without a Speaking profile', () => {
  it('allows teachers and admins to manage their roster without a Speaking workspace', () => {
    expect(renderRoute('/roster?from=writing', 'TEACHER')).toBe('<main><span>Target</span></main>');
    expect(renderRoute('/roster/', 'ADMIN')).toBe('<main><span>Target</span></main>');
    expect(renderRoute('/roster/staff?from=writing', 'ADMIN')).toBe('<main><span>Target</span></main>');
  });
  it('preserves the role and platform restrictions', () => {
    expect(renderRoute('/roster/staff', 'TEACHER')).toBe('');
    expect(renderRoute('/roster', 'STUDENT')).toBe('');
    expect(renderRoute('/roster', 'ADMIN', [])).toBe('');
    expect(renderRoute('/teaching', 'ADMIN')).toBe('');
    expect(renderRoute('/roster/other', 'TEACHER')).toBe('');
  });
});
