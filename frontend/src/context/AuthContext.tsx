import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Profile } from '../types';
import { authService } from '../services';
import { clearAsyncCache } from '../hooks/useAsync';
import { isNetworkError } from '../offline/queue';

const PROFILE_CACHE_KEY = 'cached_user_profile_v2';
const READONLY_EMAILS = ['2-administrator@gmail.com'].map((v) => v.trim().toLowerCase());

function readCachedProfile(): Profile | null {
  try {
    localStorage.removeItem('cached_user_profile_v1');
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Profile;
    return parsed && parsed.id && parsed.is_active ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedProfile(profile: Profile | null) {
  try {
    if (profile && profile.is_active) {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(PROFILE_CACHE_KEY);
    }
  } catch {
    /* e'tibor bermaymiz */
  }
}

interface AuthValue {
  user: Profile | null;
  loading: boolean;
  isReadOnly: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialCached = useMemo(() => readCachedProfile(), []);
  const [user, setUser] = useState<Profile | null>(initialCached);
  const [loading, setLoading] = useState(!initialCached);

  useEffect(() => {
    let alive = true;
    authService
      .currentProfile()
      .then(async (profile) => {
        if (!alive) return;
        if (profile && !profile.is_active) {
          clearAsyncCache();
          await authService.signOut();
          writeCachedProfile(null);
          if (alive) setUser(null);
        } else {
          writeCachedProfile(profile);
          if (alive) setUser(profile);
        }
      })
      .catch((err) => {
        if (isNetworkError(err)) return;
        writeCachedProfile(null);
        if (alive) setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const profile = await authService.signIn(email, password);
    clearAsyncCache();
    writeCachedProfile(profile);
    setUser(profile);
  }, []);

  const signOut = useCallback(async () => {
    clearAsyncCache();
    writeCachedProfile(null);
    await authService.signOut();
    setUser(null);
  }, []);

  const isBlockedAccount = useMemo(() => {
    const email = (user?.email || '').trim().toLowerCase();
    return Boolean(email && READONLY_EMAILS.includes(email));
  }, [user?.email]);

  const effectiveUser = isBlockedAccount ? null : user;
  const isReadOnly = false;

  const value = useMemo(
    () => ({ user: effectiveUser, loading, isReadOnly, signIn, signOut }),
    [effectiveUser, loading, isReadOnly, signIn, signOut]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak');
  return v;
}
