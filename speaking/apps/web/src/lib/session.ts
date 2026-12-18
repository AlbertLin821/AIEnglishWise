import { create } from 'zustand';

import type { AuthUser } from '@speakingwise/shared';

import { clearWritingSession, type AccountIdentity } from './accounts';
import { authApi, refreshSession, setAccessToken } from './api';
import { queryClient } from './queryClient';

type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

let bootstrapped = false;

interface SessionState {
  status: SessionStatus;
  /** The Speaking profile. Null when the account is signed in but has no Speaking access. */
  user: AuthUser | null;
  /** The account center identity, shared with Writing. */
  identity: AccountIdentity | null;
  bootstrap: () => Promise<void>;
  signIn: (account: string, password: string) => Promise<AccountIdentity>;
  signOut: () => Promise<void>;
  /** Reloads the Speaking profile after a failed load. */
  retryProfile: () => Promise<void>;
  setUser: (user: AuthUser) => void;
}

/** The Speaking profile exists for accounts enabled on Speaking or with read-only Speaking history. */
async function loadProfile(identity: AccountIdentity): Promise<AuthUser | null> {
  if (!identity.platforms.includes('speaking') && !identity.historyPlatforms?.includes('speaking')) return null;
  try {
    return await authApi.me();
  } catch {
    return null;
  }
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  user: null,
  identity: null,

  async bootstrap() {
    // StrictMode 會重跑一次 effect，這裡避免重複打後端
    if (bootstrapped) return;
    bootstrapped = true;

    const session = await refreshSession();
    if (!session) {
      set({ status: 'anonymous', user: null, identity: null });
      return;
    }
    const user = await loadProfile(session.identity);
    set({ status: 'authenticated', user, identity: session.identity });
  },

  async signIn(account, password) {
    const session = await authApi.login(account, password);
    // A previous user's Writing credentials must not survive into this session
    clearWritingSession();
    queryClient.clear();
    setAccessToken(session.accessToken);
    const user = await loadProfile(session.identity);
    set({ status: 'authenticated', user, identity: session.identity });
    return session.identity;
  },

  async signOut() {
    try {
      // 帳號中心的 cookie 同時屬於 Speaking 與 Writing，登出後兩邊的本機狀態都要清掉
      await authApi.logout();
    } finally {
      clearWritingSession();
      setAccessToken(null);
      queryClient.clear();
      set({ status: 'anonymous', user: null, identity: null });
    }
  },

  async retryProfile() {
    const identity = useSession.getState().identity;
    if (!identity) return;
    set({ user: await loadProfile(identity) });
  },

  setUser(user) {
    set({ user });
  },
}));
