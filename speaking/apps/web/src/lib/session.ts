import { create } from 'zustand';

import type { AuthUser, Locale } from '@speakingwise/shared';

import { authApi, refreshSession, setAccessToken } from './api';
import { queryClient } from './queryClient';

type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

let bootstrapped = false;

interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string, locale: Locale) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (user: AuthUser) => void;
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  user: null,

  async bootstrap() {
    // StrictMode 會重跑一次 effect，這裡避免重複打後端
    if (bootstrapped) return;
    bootstrapped = true;

    const session = await refreshSession();
    set({
      status: session ? 'authenticated' : 'anonymous',
      user: session?.user ?? null,
    });
  },

  async signIn(email, password) {
    const session = await authApi.login({ email, password });
    queryClient.clear();
    setAccessToken(session.accessToken);
    set({ status: 'authenticated', user: session.user });
  },

  async signUp(email, password, name, locale) {
    const session = await authApi.register({ email, password, name, locale });
    setAccessToken(session.accessToken);
    set({ status: 'authenticated', user: session.user });
  },

  async signOut() {
    if (useSession.getState().user?.role === 'ADMIN' && localStorage.getItem('outwise-admin-linked')) {
      for (const key of ['token', 'teacher', 'outwise-admin-linked']) localStorage.removeItem(key);
    }
    try {
      await authApi.logout();
    } finally {
      setAccessToken(null);
      queryClient.clear();
      set({ status: 'anonymous', user: null });
    }
  },

  setUser(user) {
    set({ user });
  },
}));
