import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { DesignProvider } from '@speakingwise/ui';
import { readStoredLocale, setupI18n } from './lib/i18n';
import './styles/index.css';

async function bootstrap() {
  await setupI18n(readStoredLocale());

  const container = document.getElementById('root');
  if (!container) {
    throw new Error('找不到 #root 節點');
  }

  createRoot(container).render(
    <StrictMode>
      <DesignProvider><App /></DesignProvider>
    </StrictMode>,
  );
}

void bootstrap();
