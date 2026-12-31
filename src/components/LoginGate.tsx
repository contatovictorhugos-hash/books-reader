'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { getProfileInitials, useUserSession } from '@/lib/user-session';
import type { ReaderUser } from '@/types/reader';

export function LoginGate({ children }: { children: React.ReactNode }) {
  const { user, loading, loginAs, createAndLogin, renameProfile, deleteProfile } =
    useUserSession();
  const [profiles, setProfiles] = useState<ReaderUser[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [search, setSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [managingId, setManagingId] = useState<string | null>(null);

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
      <div className="flex flex-1 items-center justify-center py-20">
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
      setError('Enter a name with at least 2 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await createAndLogin(trimmed);
      setNameInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRename = async (id: string) => {
    setError(null);
    setManagingId(id);
    try {
      const updated = await renameProfile(id, editValue);
      setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
      setEditingId(null);
      setEditValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename profile.');
    } finally {
      setManagingId(null);
    }
  };

  const handleDeleteProfile = async (profile: ReaderUser) => {
    const ok = window.confirm(
      `Delete profile “${profile.name}” along with its books and saved vocabulary?`
    );
    if (!ok) return;
    setError(null);
    setManagingId(profile.id);
    try {
      await deleteProfile(profile.id);
      setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete profile.');
    } finally {
      setManagingId(null);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-8 sm:px-8 sm:py-10">
      <div className="animate-fade-up w-full max-w-md">
        {/* Emblem & Heading */}
        <div className="text-center">
          <div
            className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <svg viewBox="0 0 28 28" width={28} height={28} aria-hidden="true">
              <rect x="6" y="7" width="4" height="14" rx="1.2" fill="#FCFBF8" />
              <rect x="11.5" y="5" width="4" height="16" rx="1.2" fill="#FCFBF8" fillOpacity="0.92" />
              <rect
                x="17"
                y="8"
                width="4"
                height="13"
                rx="1.2"
                transform="rotate(-9 17 8)"
                fill="#FCFBF8"
                fillOpacity="0.82"
              />
              <rect x="5" y="21.5" width="18" height="1.8" rx="0.9" fill="#FCFBF8" fillOpacity="0.72" />
            </svg>
          </div>

          <p
            className="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style={{ color: 'var(--accent)' }}
          >
            {mustCreateFirst ? 'Welcome to Index' : 'Personal Reading Room'}
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-medium tracking-[-0.02em] sm:text-4xl">
            {mustCreateFirst
              ? 'Create your reading profile'
              : creating
              ? 'New reader profile'
              : 'Who is reading today?'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {mustCreateFirst
              ? 'Enter your name to keep your books, progress, and vocabulary organized separately.'
              : creating
              ? 'Enter your name to start your own shelf and vocabulary notebook.'
              : 'Choose an existing shelf or create a new profile with just a name.'}
          </p>
        </div>

        {/* Card */}
        <div className="editorial-card mt-7 rounded-3xl p-6 sm:p-7">
          {profilesLoading ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-8">
              <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Loading profiles…
              </p>
            </div>
          ) : creating ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="index-reader-name"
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
                    id="index-reader-name"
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

              {error && (
                <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  {error}
                </p>
              )}

              <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                {filteredProfiles.map((profile) => {
                  const isEditing = editingId === profile.id;
                  const isBusy = managingId === profile.id;

                  if (isEditing) {
                    return (
                      <div
                        key={profile.id}
                        className="flex items-center gap-2 rounded-2xl border px-3 py-2.5"
                        style={{
                          borderColor: 'var(--accent)',
                          backgroundColor: 'var(--bg)',
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={60}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveRename(profile.id);
                            if (e.key === 'Escape') {
                              setEditingId(null);
                              setEditValue('');
                            }
                          }}
                          aria-label="New profile name"
                          className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
                          style={{
                            borderColor: 'var(--border-strong)',
                            backgroundColor: 'var(--surface)',
                            color: 'var(--ink)',
                          }}
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveRename(profile.id)}
                          aria-label="Save new name"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer"
                          style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditValue('');
                          }}
                          aria-label="Cancel rename"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border cursor-pointer"
                          style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={profile.id}
                      className="group flex items-center gap-1.5 rounded-2xl border px-3 py-2.5 transition-all hover:border-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--bg)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => void loginAs(profile)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                          style={{ backgroundColor: profile.avatar_color }}
                        >
                          {getProfileInitials(profile.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-editorial text-lg font-medium leading-tight">
                            {profile.name}
                          </p>
                          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                            Open shelf
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(profile.id);
                            setEditValue(profile.name);
                            setError(null);
                          }}
                          aria-label={`Rename ${profile.name}`}
                          title="Rename profile"
                          className="flex h-7 w-7 items-center justify-center rounded-full opacity-45 transition-opacity hover:opacity-100 cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteProfile(profile)}
                          aria-label={`Delete ${profile.name}`}
                          title="Delete profile"
                          className="flex h-7 w-7 items-center justify-center rounded-full opacity-45 transition-opacity hover:opacity-100 cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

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
