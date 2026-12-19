import { lazy, Suspense, useEffect } from 'react';

import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DelayedStatus, EmptyState } from '@speakingwise/ui';
import { PublicAuthLayout } from './features/auth/PublicAuthLayout';

import { AppLayout } from './app/AppLayout';
import { AuthRoute } from './app/AuthRoute';
import { ScrollToTop } from './app/ScrollToTop';
import { teachingRedirect } from './app/teachingRedirect';
const HomePage = lazy(() => import('./features/home/HomePage').then((m) => ({ default: m.HomePage })));
const LoginPage = lazy(() => import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const PasswordRecoveryPage = lazy(() => import('./features/auth/PasswordRecoveryPage').then(m => ({ default: m.PasswordRecoveryPage })));
const AccountSecurityPage = lazy(() => import('./features/settings/AccountSecurityPage').then(m => ({ default: m.AccountSecurityPage })));
const MaterialsPage = lazy(() => import('./features/materials/MaterialsPage').then((m) => ({ default: m.MaterialsPage })));
const MockPage = lazy(() => import('./features/mock/MockPage').then((m) => ({ default: m.MockPage })));
const PracticePage = lazy(() => import('./features/practice/PracticePage').then((m) => ({ default: m.PracticePage })));
const ProgressPage = lazy(() => import('./features/progress/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const AttemptPage = lazy(() => import('./features/progress/AttemptPage').then((m) => ({ default: m.AttemptPage })));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const RosterPage = lazy(() => import('./features/roster/RosterPage').then((m) => ({ default: m.RosterPage })));
const TeachingPage = lazy(() => import('./features/settings/TeachingPage').then((m) => ({ default: m.TeachingPage })));
const SpeakingPage = lazy(() => import('./features/speaking/SpeakingPage').then((m) => ({ default: m.SpeakingPage })));
import { useSession } from './lib/session';
import { queryClient } from './lib/queryClient';

function SpeakingSession() {
  const bootstrap = useSession((state) => state.bootstrap);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);
  return null;
}

/** Old Writing login URLs now land on the single login page. */
function WritingLoginRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  params.set('platform', 'writing');
  return <Navigate to={`/login?${params.toString()}`} replace />;
}

function LegacyStaffRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/roster', search }} replace />;
}

/** Old management URLs, the legacy class editor (`?class=`) included, land on the roster pages. */
function TeachingGate({ children }: { children: React.ReactNode }) {
  const { search } = useLocation();
  const target = teachingRedirect(search);
  return target ? <Navigate to={target} replace /> : <>{children}</>;
}

export function App({ Teaching = TeachingPage }: { Teaching?: React.ComponentType }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <SpeakingSession />
        <ScrollToTop />
        <Suspense fallback={<DelayedStatus><div role="status" className="p-6 text-center text-sm">載入中…</div></DelayedStatus>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<PasswordRecoveryPage />} />
          <Route path="/writing/login" element={<WritingLoginRedirect />} />
          <Route
            element={
              <AuthRoute>
                <AppLayout />
              </AuthRoute>
            }
          >
            <Route index element={<HomePage />} />
            <Route path="/practice" element={<PracticePage />} />
            <Route path="/practice/:taskId" element={<SpeakingPage />} />
            <Route path="/mock" element={<MockPage />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/progress/:attemptId" element={<AttemptPage />} />
            <Route path="/materials" element={<MaterialsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/account-security" element={<AccountSecurityPage />} />
            <Route path="/roster" element={<RosterPage />} />
            <Route path="/roster/staff" element={<LegacyStaffRedirect />} />
            <Route path="/teaching" element={<TeachingGate><Teaching /></TeachingGate>} />
          </Route>
          <Route path="*" element={<PublicAuthLayout><h1 className="text-2xl font-semibold">404</h1><EmptyState title="找不到頁面 / Page not found / Không tìm thấy trang" description="請返回口說首頁。Return to Speaking home. Trở về trang chủ Speaking." /><Link className="inline-flex min-h-11 items-center text-brand underline" to="/">口說首頁 / Speaking home / Trang chủ</Link></PublicAuthLayout>} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
