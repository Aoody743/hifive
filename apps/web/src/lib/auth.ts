import { create } from 'zustand';
import type { PublicUser } from '@hfi/shared';
import { apiRequest, getStoredToken, setStoredToken } from './api';

interface AuthState {
  user: PublicUser | null;
  ready: boolean;
  loading: boolean;
  hydrate: () => Promise<void>;
  setSession: (token: string, user: PublicUser) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  ready: false,
  loading: false,

  setSession: (token, user) => {
    setStoredToken(token);
    set({
      user,
      ready: true,
    });
  },

  hydrate: async () => {
    const token = getStoredToken();
    if (!token) {
      try {
        const res = await apiRequest<{ accessToken: string; user: PublicUser }>(
          '/api/v1/auth/refresh',
          { method: 'POST' },
          false,
        );
        setStoredToken(res.data.accessToken);
        set({
          user: res.data.user,
          ready: true,
        });
      } catch {
        set({ user: null, ready: true });
      }
      return;
    }

    set({ loading: true });
    try {
      const res = await apiRequest<PublicUser>('/api/v1/me');
      set({
        user: res.data,
        ready: true,
        loading: false,
      });
    } catch {
      setStoredToken(null);
      set({ user: null, ready: true, loading: false });
    }
  },

  refreshUser: async () => {
    try {
      const res = await apiRequest<PublicUser>('/api/v1/me');
      set({ user: res.data });
    } catch {
      // ignore
    }
  },

  logout: async () => {
    try {
      await apiRequest('/api/v1/auth/logout', { method: 'POST' }, false);
    } catch {
      // ignore
    }
    setStoredToken(null);
    set({ user: null, ready: true });
  },
}));
