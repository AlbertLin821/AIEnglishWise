import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { LoadingState } from '@speakingwise/ui';

import { useSession } from '../lib/session';

/** 尚未登入時導向登入頁，登入後回到原本想去的頁面。 */
export function AuthRoute({ children }: { children: ReactNode }) {
  const status = useSession((state) => state.status);
  const role = useSession((state) => state.user?.role);
  const location = useLocation();

  if (status === 'loading') {
    return <LoadingState label="載入中" />;
  }

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const staff = role === 'ADMIN' || role === 'TEACHER';
  const studentPage = location.pathname === '/' || /^\/(practice|mock|progress)(?:\/|$)/.test(location.pathname);
  if (staff && studentPage) return <Navigate to="/teaching" replace />;
  if (!staff && /^\/(teaching|materials)(?:\/|$)/.test(location.pathname)) return <Navigate to="/" replace />;
  return <>{children}</>;
}
