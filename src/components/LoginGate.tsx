'use client';

import { useState } from 'react';
import { ArrowRight, KeyRound, Loader2, Lock, Mail, User } from 'lucide-react';
import { useUserSession } from '@/lib/user-session';

export function LoginGate({ children }: { children: React.ReactNode }) {
  const { user, loading, signIn, signUp } = useUserSession();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [masterKey, setMasterKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        if (name.trim().length < 2) {
          throw new Error('Please enter a name with at least 2 characters.');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        if (!masterKey.trim()) {
          throw new Error('Master invite key is required to create an account.');
        }
        await signUp({ name, email, password, masterKey });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-8 sm:px-8 sm:py-10">
      <div className="animate-fade-up w-full max-w-md">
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
            Invite-Only Reading Room
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-medium tracking-[-0.02em] sm:text-4xl">
            {mode === 'signin' ? 'Welcome back to Index' : 'Create your account'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {mode === 'signin'
              ? 'Sign in to access your private library, reading progress, and vocabulary.'
              : 'New accounts require the master invite key stored privately in Supabase.'}
          </p>
        </div>

        <div className="editorial-card mt-6 rounded-3xl p-6 sm:p-7">
          {/* Segmented mode switcher */}
          <div
            className="mb-5 grid grid-cols-2 gap-1 rounded-full border p-1"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className="rounded-full py-1.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'signin' ? 'var(--surface)' : 'transparent',
                color: mode === 'signin' ? 'var(--ink)' : 'var(--muted)',
                boxShadow: mode === 'signin' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className="rounded-full py-1.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'signup' ? 'var(--surface)' : 'transparent',
                color: mode === 'signup' ? 'var(--ink)' : 'var(--muted)',
                boxShadow: mode === 'signup' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Create account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="index-name"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-[0.14em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Name
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    id="index-name"
                    type="text"
                    required
                    maxLength={60}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink)',
                    }}
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="index-email"
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.14em]"
                style={{ color: 'var(--muted)' }}
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  id="index-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--ink)',
                  }}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="index-password"
                className="mb-1 block text-[11px] font-medium uppercase tracking-[0.14em]"
                style={{ color: 'var(--muted)' }}
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  id="index-password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  className="w-full rounded-xl border py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--ink)',
                  }}
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="index-master-key"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-[0.14em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Master invite key
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: 'var(--accent)' }}
                  />
                  <input
                    id="index-master-key"
                    type="password"
                    required
                    autoComplete="off"
                    value={masterKey}
                    onChange={(e) => setMasterKey(e.target.value)}
                    placeholder="Enter master key"
                    className="w-full rounded-xl border py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink)',
                    }}
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{mode === 'signin' ? 'Sign in' : 'Create account'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
