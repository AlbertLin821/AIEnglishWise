import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import PlatformEntry from './pages/PlatformEntry';
import StartupBoundary from './components/StartupBoundary';

export function mountPublicHome() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode><StartupBoundary><PlatformEntry /></StartupBoundary></StrictMode>,
  );
}
