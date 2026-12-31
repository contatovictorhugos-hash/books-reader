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

const AVATAR_COLORS = ['#B85635', '#2D4739', '#2F3E4E', '#7E5D34', '#6E3D4B'];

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

interface SignUpPayload {
  name: string;
  email: string;
  password: string;
  masterKey: string;
}

interface UserSessionContextValue {
  user: ReaderUser | null;
  accessToken: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (payload: SignUpPayload) => Promise<void>;
  renameCurrentUser: (newName: string) => Promise<ReaderUser>;
  logout: () => Promise<void>;
}

const UserSessionContext = createContext<UserSessionContextValue | null>(null);

const inFlightProfiles = new Map<string, Promise<ReaderUser>>();

async function fetchOrCreateProfile(
  userId: string,
  email: string,
  fallbackName?: string
): Promise<ReaderUser> {
  const pending = inFlightProfiles.get(userId);
  if (pending) return pending;

  const task = (async (): Promise<ReaderUser> => {
    const supabase = getSupabaseClient();
    const { data: existing } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (existing) {
      return {
        id: existing.id,
        email,
        name: existing.name,
        avatar_color: existing.avatar_color,
        created_at: existing.created_at,
        updated_at: existing.updated_at,
      };
    }

    const name = (fallbackName ?? email.split('@')[0] ?? 'Reader').slice(0, 60);
    const { data: created, error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          name,
          avatar_color: pickAvatarColor(name),
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (error || !created) {
      return {
        id: userId,
        email,
        name,
        avatar_color: pickAvatarColor(name),
        created_at: new Date().toISOString(),
      };
    }

    return {
      id: created.id,
      email,
      name: created.name,
      avatar_color: created.avatar_color,
      created_at: created.created_at,
      updated_at: created.updated_at,
    };
  })();

  inFlightProfiles.set(userId, task);
  try {
    return await task;
  } finally {
    inFlightProfiles.delete(userId);
  }
}

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ReaderUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseClient();
    let active = true;

    const applySession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!active) return;

        if (session?.user) {
          setAccessToken(session.access_token);
          const profile = await fetchOrCreateProfile(
            session.user.id,
            session.user.email ?? '',
            typeof session.user.user_metadata?.name === 'string'
              ? session.user.user_metadata.name
              : undefined
          );
          if (active) setUser(profile);
        } else {
          setAccessToken(null);
          setUser(null);
        }
      } catch {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void applySession();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return;
        if (session?.user) {
          setAccessToken(session.access_token);
          void fetchOrCreateProfile(
            session.user.id,
            session.user.email ?? '',
            typeof session.user.user_metadata?.name === 'string'
              ? session.user.user_metadata.name
              : undefined
          ).then((profile) => {
            if (active) setUser(profile);
          });
        } else {
          setAccessToken(null);
          setUser(null);
        }
      }
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.session || !data.user) {
      throw new Error(error?.message ?? 'Invalid email or password.');
    }
    setAccessToken(data.session.access_token);
    const profile = await fetchOrCreateProfile(
      data.user.id,
      data.user.email ?? '',
      typeof data.user.user_metadata?.name === 'string'
        ? data.user.user_metadata.name
        : undefined
    );
    setUser(profile);
  }, []);

  const signUp = useCallback(
    async ({ name, email, password, masterKey }: SignUpPayload) => {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          masterKey: masterKey.trim(),
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not create account.');
      }
      await signIn(email, password);
    },
    [signIn]
  );

  const renameCurrentUser = useCallback(
    async (rawName: string): Promise<ReaderUser> => {
      if (!user) throw new Error('Not signed in.');
      const cleanName = rawName.replace(/\s+/g, ' ').trim();
      if (cleanName.length < 2) {
        throw new Error('Name must have at least 2 characters.');
      }
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('profiles')
        .update({ name: cleanName, updated_at: new Date().toISOString() })
        .eq('id', user.id)
        .select('*')
        .single();
      if (error || !data) {
        throw new Error(error?.message ?? 'Could not update name.');
      }
      const updated: ReaderUser = {
        id: data.id,
        email: user.email,
        name: data.name,
        avatar_color: data.avatar_color,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };
      setUser(updated);
      return updated;
    },
    [user]
  );

  const logout = useCallback(async () => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      // Ensure local state is still cleared even if server session was already invalidated
      setAccessToken(null);
      setUser(null);
      return;
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo<UserSessionContextValue>(
    () => ({ user, accessToken, loading, signIn, signUp, renameCurrentUser, logout }),
    [user, accessToken, loading, signIn, signUp, renameCurrentUser, logout]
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
