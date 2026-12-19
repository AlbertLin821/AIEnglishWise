import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '@speakingwise/ui';
import { profileGate } from '../lib/accounts';

import { useSession } from '../lib/session';

/** 尚未登入時導向登入頁，登入後回到原本想去的頁面。 */
export function AuthRoute({ children }: { children: ReactNode }) {
  const status = useSession((state) => state.status);
  const role = useSession((state) => state.user?.role);
  const user = useSession((state) => state.user);
  const identity = useSession((state) => state.identity);
  const retryProfile = useSession((state) => state.retryProfile);
  const { t } = useTranslation();
  const location = useLocation();

  if (status === 'loading') {
    return <LoadingState label="載入中" />;
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // 已登入但沒有口說權限的帳號，交給登入頁依平台分流
  const gate = profileGate(identity, user);
  if (gate === 'writing') {
    const path = location.pathname.replace(/\/$/, '');
    const staff = identity?.role === 'TEACHER' || identity?.role === 'ADMIN';
    if (staff && identity.platforms.includes('writing') &&
        (path === '/roster' || (identity.role === 'ADMIN' && path === '/roster/staff'))) {
      // The shared layout uses the Writing identity for these pages, even without a Speaking profile.
      return <>{children}</>;
    }
    return <Navigate to="/login?platform=writing" replace />;
  }
  if (gate === 'error') return <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void retryProfile()} />;
  const staff = role === 'ADMIN' || role === 'TEACHER';
  const studentPage = location.pathname === '/' || /^\/(practice|mock|progress)(?:\/|$)/.test(location.pathname);
  if (staff && studentPage) return <Navigate to="/teaching" replace />;
  if (!staff && /^\/(teaching|materials)(?:\/|$)/.test(location.pathname)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
