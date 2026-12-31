'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Plus, Search, User } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import type { ReaderUser } from '@/types/reader';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function LoginGate({ children }: { children: React.ReactNode }) {
  const { user, loading, loginAs, createAndLogin } = useUserSession();
  const [profiles, setProfiles] = useState<ReaderUser[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  useEffect(() => {
    if (loading || user) return;
    let active = true;

    const loadProfiles = async () => {
      setProfilesLoading(true);
      try {
        const supabase = getSupabaseClient();
        const { data, error: fetchErr } = await supabase
          .from('reader_users')
          .select('*')
          .order('last_active_at', { ascending: false });

        if (!fetchErr && data && active) {
          setProfiles(data as ReaderUser[]);
        }
      } finally {
        if (active) setProfilesLoading(false);
      }
    };

    void loadProfiles();
    return () => {
      active = false;
    };
  }, [loading, user]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => p.name.toLowerCase().includes(q));
  }, [profiles, search]);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
      </div>
    );
  }

  if (user) {
    return <>{children}</>;
  }

  const mustCreateFirst = !profilesLoading && profiles.length === 0;
  const creating = mustCreateFirst || showCreateForm;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = nameInput.trim();
    if (trimmed.length < 2) {
      setError('Digite um nome com pelo menos 2 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      await createAndLogin(trimmed);
      setNameInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o perfil.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center justify-center px-5 py-14 sm:px-8">
      <div className="animate-fade-up w-full max-w-md">
        {/* Emblem & Heading */}
        <div className="text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm" style={{ backgroundColor: 'var(--accent)' }}>
            <svg
              viewBox="0 0 28 28"
              width={28}
              height={28}
              aria-hidden="true"
            >
              <path
                d="M6.5 7.5c2.6-.6 5.2-.1 7.5 1.5 2.3-1.6 4.9-2.1 7.5-1.5v13c-2.6-.6-5.2-.1-7.5 1.4-2.3-1.5-4.9-2-7.5-1.4v-13Z"
                fill="none"
                stroke="#FCFBF8"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <line x1="14" y1="9" x2="14" y2="21.9" stroke="#FCFBF8" strokeWidth="1.5" />
            </svg>
          </div>

          <p
            className="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style={{ color: 'var(--accent)' }}
          >
            {mustCreateFirst ? 'Welcome to Folio' : 'Personal Reading Room'}
          </p>
          <h1 className="font-editorial mt-2.5 text-3xl font-medium tracking-[-0.02em] sm:text-4xl">
            {mustCreateFirst
              ? 'Create your reading profile'
              : creating
              ? 'New reader profile'
              : 'Who is reading today?'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {mustCreateFirst
              ? 'Just enter your name to keep your books, progress, and vocabulary organized separately.'
              : creating
              ? 'Enter your name to start your own shelf and vocabulary notebook.'
              : 'Choose an existing shelf or create a new profile with just a name.'}
          </p>
        </div>

        {/* Card */}
        <div className="editorial-card mt-8 rounded-3xl p-6 sm:p-7">
          {profilesLoading ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-10">
              <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Loading profiles…
              </p>
            </div>
          ) : creating ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="folio-reader-name"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-[0.14em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Your name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    id="folio-reader-name"
                    type="text"
                    autoFocus
                    maxLength={60}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Victor, Marina, Clara…"
                    className="w-full rounded-xl border py-3 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink)',
                    }}
                  />
                </div>
              </div>

              {error && (
                <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>
                      {mustCreateFirst ? 'Create profile & start reading' : 'Create & enter shelf'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              {!mustCreateFirst && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setError(null);
                  }}
                  className="w-full rounded-full py-2 text-xs font-medium transition-opacity hover:opacity-75 cursor-pointer"
                  style={{ color: 'var(--muted)' }}
                >
                  Back to existing profiles
                </button>
              )}
            </form>
          ) : (
            <div className="space-y-4">
              {profiles.length > 4 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Find a profile…"
                    className="w-full rounded-full border py-2 pl-10 pr-4 text-sm outline-none focus:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink)',
                    }}
                  />
                </div>
              )}

              <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                {filteredProfiles.map((profile) => (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => void loginAs(profile)}
                    className="group flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all hover:border-[var(--accent)] cursor-pointer"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                        style={{ backgroundColor: profile.avatar_color }}
                      >
                        {getInitials(profile.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-editorial text-lg font-medium leading-tight">
                          {profile.name}
                        </p>
                        <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                          Open shelf
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                      style={{ color: 'var(--muted)' }}
                    />
                  </button>
                ))}

                {filteredProfiles.length === 0 && (
                  <p className="py-6 text-center text-sm" style={{ color: 'var(--muted)' }}>
                    No profiles match “{search}”.
                  </p>
                )}
              </div>

              <div className="border-t pt-4" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(true);
                    setError(null);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-full border py-2.5 text-sm font-medium transition-colors hover:border-[var(--accent)] cursor-pointer"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                >
                  <Plus className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  <span>New profile</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
