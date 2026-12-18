import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { useSession } from './lib/session';
import { api } from './lib/api';
import { queryClient } from './lib/queryClient';
import { managementSection } from './app/managementNav';
import { App } from './App';
import { DesignProvider } from '@speakingwise/ui';
import { readStoredLocale, setupI18n } from './lib/i18n';
import './styles/index.css';

async function bootstrap() {
  const teaching = location.pathname === import.meta.env.BASE_URL + 'teaching';
  // Started before the first render so the token is on its way when the first requests go out.
  const session = useSession.getState().bootstrap();
  if (teaching) void session.then(() => {
    const user = useSession.getState().user;
    if (!user || !['ADMIN', 'TEACHER'].includes(user.role ?? '')) return;
    if (managementSection(new URLSearchParams(location.search), location.hash) !== 'overview') return;
    void queryClient.prefetchQuery({
      queryKey: ['staff-overview', user.id, user.role],
      queryFn: () => api.get('/adaptive/overview'),
    });
    void queryClient.prefetchQuery({
      queryKey: ['classes', user.id, user.role, 'active'],
      queryFn: () => api.get('/teaching/classes'),
    });
  });
  const [initial] = await Promise.all([
    teaching ? import('./features/settings/TeachingPage').catch(() => undefined) : undefined,
    setupI18n(readStoredLocale()),
  ]);

  const container = document.getElementById('root');
  if (!container) {
    throw new Error('找不到 #root 節點');
  }

  createRoot(container).render(
    <StrictMode>
      <DesignProvider><App Teaching={initial?.TeachingPage} /></DesignProvider>
    </StrictMode>,
  );
}

void bootstrap();
