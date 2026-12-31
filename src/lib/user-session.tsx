'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import type { ReaderUser } from '@/types/reader';

const STORAGE_KEY = 'index-active-user-v1';
const LEGACY_STORAGE_KEY = 'folio-active-user-v1';
const COOKIE_NAME = 'index_user_id';
const LEGACY_COOKIE_NAME = 'folio_user_id';

const AVATAR_COLORS = [
  '#B85635',
  '#2D4739',
  '#2F3E4E',
  '#7E5D34',
  '#6E3D4B',
];

export function getProfileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function pickAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function setSessionCookie(userId: string | null) {
  if (typeof document === 'undefined') return;
  if (userId) {
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(
      userId
    )}; path=/; max-age=31536000; samesite=lax`;
  } else {
    document.cookie = `${COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
    document.cookie = `${LEGACY_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`;
  }
}

function readCookieUserId(): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';').map((part) => part.trim());
  for (const name of [COOKIE_NAME, LEGACY_COOKIE_NAME]) {
    const match = parts.find((part) => part.startsWith(`${name}=`));
    if (match) {
      const value = decodeURIComponent(match.slice(name.length + 1));
      if (value) return value;
    }
  }
  return null;
}

function readStoredUserId(): string | null {
  if (typeof window === 'undefined') return null;
  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ReaderUser>;
        if (parsed?.id) return parsed.id;
      }
    } catch {
      // Ignore malformed storage
    }
  }
  return readCookieUserId();
}

function persistLocalUser(user: ReaderUser | null) {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
  } catch {
    // Ignore quota errors
  }
  setSessionCookie(user?.id ?? null);
}

interface UserSessionContextValue {
  user: ReaderUser | null;
  loading: boolean;
  loginAs: (profile: ReaderUser) => Promise<void>;
  createAndLogin: (name: string) => Promise<ReaderUser>;
  renameProfile: (id: string, newName: string) => Promise<ReaderUser>;
  deleteProfile: (id: string) => Promise<void>;
  logout: () => void;
}

const UserSessionContext = createContext<UserSessionContextValue | null>(null);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ReaderUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        const storedId = readStoredUserId();
        if (!storedId) {
          if (active) setLoading(false);
          return;
        }

        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('reader_users')
          .select('*')
          .eq('id', storedId)
          .maybeSingle();

        if (!error && data && active) {
          const verified = data as ReaderUser;
          setUser(verified);
          persistLocalUser(verified);
          void supabase
            .from('reader_users')
            .update({ last_active_at: new Date().toISOString() })
            .eq('id', verified.id);
        } else if (active) {
          persistLocalUser(null);
          setUser(null);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const loginAs = useCallback(async (profile: ReaderUser) => {
    const now = new Date().toISOString();
    const updated: ReaderUser = { ...profile, last_active_at: now };
    setUser(updated);
    persistLocalUser(updated);
    try {
      const supabase = getSupabaseClient();
      await supabase
        .from('reader_users')
        .update({ last_active_at: now })
        .eq('id', profile.id);
    } catch {
      // Keep local session even if timestamp update fails
    }
  }, []);

  const createAndLogin = useCallback(async (rawName: string): Promise<ReaderUser> => {
    const cleanName = rawName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      throw new Error('Please enter a name with at least 2 characters.');
    }
    const normalized = cleanName.toLowerCase();
    const supabase = getSupabaseClient();

    const { data: existing } = await supabase
      .from('reader_users')
      .select('*')
      .eq('normalized_name', normalized)
      .maybeSingle();

    if (existing) {
      const profile = existing as ReaderUser;
      await loginAs(profile);
      return profile;
    }

    const { data: created, error } = await supabase
      .from('reader_users')
      .insert({
        name: cleanName,
        normalized_name: normalized,
        avatar_color: pickAvatarColor(cleanName),
        last_active_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(error?.message ?? 'Could not create reader profile.');
    }

    const profile = created as ReaderUser;
    setUser(profile);
    persistLocalUser(profile);
    return profile;
  }, [loginAs]);

  const renameProfile = useCallback(async (id: string, rawName: string): Promise<ReaderUser> => {
    const cleanName = rawName.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) {
      throw new Error('Name must have at least 2 characters.');
    }
    const normalized = cleanName.toLowerCase();
    const supabase = getSupabaseClient();

    const { data: updated, error } = await supabase
      .from('reader_users')
      .update({
        name: cleanName,
        normalized_name: normalized,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !updated) {
      throw new Error(
        error?.code === '23505'
          ? 'Another profile already uses that name.'
          : error?.message ?? 'Could not rename profile.'
      );
    }

    const profile = updated as ReaderUser;
    if (user?.id === id) {
      setUser(profile);
      persistLocalUser(profile);
    }
    return profile;
  }, [user]);

  const deleteProfile = useCallback(async (id: string): Promise<void> => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('reader_users').delete().eq('id', id);
    if (error) {
      throw new Error(error.message ?? 'Could not delete profile.');
    }
    if (user?.id === id) {
      setUser(null);
      persistLocalUser(null);
    }
  }, [user]);

  const logout = useCallback(() => {
    setUser(null);
    persistLocalUser(null);
  }, []);

  const value = useMemo<UserSessionContextValue>(
    () => ({ user, loading, loginAs, createAndLogin, renameProfile, deleteProfile, logout }),
    [user, loading, loginAs, createAndLogin, renameProfile, deleteProfile, logout]
  );

  return (
    <UserSessionContext.Provider value={value}>
      {children}
    </UserSessionContext.Provider>
  );
}

export function useUserSession() {
  const ctx = useContext(UserSessionContext);
  if (!ctx) {
    throw new Error('useUserSession must be used inside <UserProvider>.');
  }
  return ctx;
}
