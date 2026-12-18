import { create } from 'zustand';

import type { AuthUser } from '@speakingwise/shared';

import { accountsSetInitialPassword, clearWritingSession, type AccountIdentity, type Session } from './accounts';
import { authApi, refreshSession, setAccessToken } from './api';
import { queryClient } from './queryClient';

type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

let bootstrapped = false;

/**
 * Who was signed in on the last visit: the identity and the Speaking profile, never a token. Coming back
 * from Writing reloads the whole app, and this lets the shell draw at once while the account center
 * confirms the session in the background.
 */
const SNAPSHOT_KEY = 'speakingSession';

function readSnapshot(): { user: AuthUser | null; identity: AccountIdentity } | null {
  try {
    const value = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? 'null');
    return value?.identity?.id && Array.isArray(value.identity.platforms) ? { user: value.user ?? null, identity: value.identity } : null;
  } catch {
    return null;
  }
}

function writeSnapshot(user: AuthUser | null, identity: AccountIdentity | null) {
  try {
    if (identity) localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ user, identity }));
    else localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // Storage can be unavailable (private mode); the app then just waits for the account center.
  }
}

const remembered = readSnapshot();

interface SessionState {
  status: SessionStatus;
  /** False while the session shown comes from the last visit and the account center has not answered yet. */
  confirmed: boolean;
  /** The Speaking profile. Null when the account is signed in but has no Speaking access. */
  user: AuthUser | null;
  /** The account center identity, shared with Writing. */
  identity: AccountIdentity | null;
  bootstrap: () => Promise<void>;
  signIn: (account: string, password: string) => Promise<AccountIdentity>;
  /** The first sign-in of an account that still has the default password. */
  signInWithNewPassword: (account: string, current: string, next: string) => Promise<AccountIdentity>;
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

/** Makes a freshly issued session the current one. */
async function adopt(session: Session, set: (state: Partial<SessionState>) => void): Promise<AccountIdentity> {
  // A previous user's Writing credentials must not survive into this session
  clearWritingSession();
  queryClient.clear();
  setAccessToken(session.accessToken);
  const user = await loadProfile(session.identity);
  writeSnapshot(user, session.identity);
  set({ status: 'authenticated', confirmed: true, user, identity: session.identity });
  return session.identity;
}

export const useSession = create<SessionState>((set) => ({
  status: remembered ? 'authenticated' : 'loading',
  confirmed: false,
  user: remembered?.user ?? null,
  identity: remembered?.identity ?? null,

  async bootstrap() {
    // StrictMode 會重跑一次 effect，這裡避免重複打後端
    if (bootstrapped) return;
    bootstrapped = true;

    const session = await refreshSession();
    if (!session) {
      // What was drawn from the last visit belonged to a session that is gone.
      if (remembered) queryClient.clear();
      writeSnapshot(null, null);
      set({ status: 'anonymous', confirmed: true, user: null, identity: null });
      return;
    }
    // Someone else signed in since the last visit: nothing fetched for the remembered account may stay.
    if (remembered && remembered.identity.id !== session.identity.id) queryClient.clear();
    const user = await loadProfile(session.identity);
    writeSnapshot(user, session.identity);
    set({ status: 'authenticated', confirmed: true, user, identity: session.identity });
  },

  async signIn(account, password) {
    return adopt(await authApi.login(account, password), set);
  },

  async signInWithNewPassword(account, current, next) {
    return adopt(await accountsSetInitialPassword(account, current, next), set);
  },

  async signOut() {
    try {
      // 帳號中心的 cookie 同時屬於 Speaking 與 Writing，登出後兩邊的本機狀態都要清掉
      await authApi.logout();
    } finally {
      clearWritingSession();
      setAccessToken(null);
      queryClient.clear();
      writeSnapshot(null, null);
      set({ status: 'anonymous', confirmed: true, user: null, identity: null });
    }
  },

  async retryProfile() {
    const identity = useSession.getState().identity;
    if (!identity) return;
    const user = await loadProfile(identity);
    writeSnapshot(user, identity);
    set({ user });
  },

  setUser(user) {
    writeSnapshot(user, useSession.getState().identity);
    set({ user });
  },
}));
