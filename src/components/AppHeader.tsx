'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import {
  DEFAULT_PREFERENCES,
  applyThemeAttribute,
  loadLocalPreferences,
  saveRemotePreferences,
} from '@/lib/preferences';
import type { ReaderTheme } from '@/types/reader';

const THEME_SWATCHES: Array<{ id: ReaderTheme; label: string; color: string }> = [
  { id: 'light', label: 'Warm paper theme', color: '#F6F3EC' },
  { id: 'sepia', label: 'Sepia parchment theme', color: '#E8D9B9' },
  { id: 'dark', label: 'Night ink theme', color: '#1F1E1B' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppHeader({ initialVocabCount }: { initialVocabCount?: number }) {
  const pathname = usePathname();
  const { user, logout } = useUserSession();
  const [vocabCount, setVocabCount] = useState<number | null>(
    typeof initialVocabCount === 'number' ? initialVocabCount : null
  );
  const [theme, setTheme] = useState<ReaderTheme>(() =>
    typeof window === 'undefined' ? DEFAULT_PREFERENCES.theme : loadLocalPreferences().theme
  );

  useEffect(() => {
    if (!user) return;
    let active = true;
    const loadCount = async () => {
      try {
        const supabase = getSupabaseClient();
        const { count } = await supabase
          .from('vocab_entries')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id);
        if (active && typeof count === 'number') {
          setVocabCount(count);
        }
      } catch {
        // Silent badge failure
      }
    };
    void loadCount();
    return () => {
      active = false;
    };
  }, [pathname, user]);

  const handleThemeSwitch = (nextTheme: ReaderTheme) => {
    setTheme(nextTheme);
    applyThemeAttribute(nextTheme);
    const current = loadLocalPreferences();
    void saveRemotePreferences({ ...current, theme: nextTheme });
  };

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-xl transition-colors"
      style={{
        borderColor: 'color-mix(in srgb, var(--border) 75%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--bg) 85%, transparent)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-8">
        <Link href="/" className="group flex shrink-0 items-center gap-2.5">
          <svg
            viewBox="0 0 28 28"
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 transition-transform duration-200 group-hover:scale-105"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="8" fill="var(--accent)" />
            <path
              d="M7.5 8.5c2.4-.5 4.7-.1 6.5 1.3 1.8-1.4 4.1-1.8 6.5-1.3v11c-2.4-.5-4.7-.1-6.5 1.2-1.8-1.3-4.1-1.7-6.5-1.2v-11Z"
              fill="none"
              stroke="#FCFBF8"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <line x1="14" y1="9.8" x2="14" y2="20.7" stroke="#FCFBF8" strokeWidth="1.35" />
          </svg>
          <span className="font-editorial text-[21px] font-medium tracking-[-0.02em]">
            Folio
          </span>
        </Link>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3.5">
          {user && (
            <nav
              className="flex items-center rounded-full border p-0.5 sm:p-1"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'color-mix(in srgb, var(--surface) 85%, transparent)',
              }}
            >
              <Link
                href="/"
                className="rounded-full px-2.5 py-1 text-xs font-medium transition-all sm:px-3.5 sm:py-1.5 sm:text-[13px]"
                style={{
                  backgroundColor: pathname === '/' ? 'var(--surface-subtle)' : 'transparent',
                  color: pathname === '/' ? 'var(--ink)' : 'var(--muted)',
                }}
              >
                Library
              </Link>
              <Link
                href="/vocabulary"
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all sm:px-3.5 sm:py-1.5 sm:text-[13px]"
                style={{
                  backgroundColor:
                    pathname === '/vocabulary' ? 'var(--surface-subtle)' : 'transparent',
                  color: pathname === '/vocabulary' ? 'var(--ink)' : 'var(--muted)',
                }}
              >
                <span>Vocabulary</span>
                {vocabCount !== null && vocabCount > 0 && (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    {vocabCount}
                  </span>
                )}
              </Link>
            </nav>
          )}

          {/* 3-dot paper theme switcher */}
          <div
            className="hidden sm:flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1.5"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'color-mix(in srgb, var(--surface) 85%, transparent)',
            }}
            role="group"
            aria-label="Theme"
          >
            {THEME_SWATCHES.map((swatch) => {
              const active = theme === swatch.id;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  onClick={() => handleThemeSwitch(swatch.id)}
                  aria-label={swatch.label}
                  title={swatch.label}
                  className="h-4 w-4 rounded-full transition-transform hover:scale-110 cursor-pointer"
                  style={{
                    backgroundColor: swatch.color,
                    border: active
                      ? '2px solid var(--accent)'
                      : '1px solid var(--border-strong)',
                    transform: active ? 'scale(1.12)' : undefined,
                  }}
                />
              );
            })}
          </div>

          {user && (
            <button
              type="button"
              onClick={logout}
              title={`Switch profile (signed in as ${user.name})`}
              className="flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1 pr-2 text-xs font-medium transition-colors hover:border-[var(--accent)] cursor-pointer sm:pr-2.5"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink-soft)',
              }}
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                style={{ backgroundColor: user.avatar_color }}
              >
                {getInitials(user.name)}
              </span>
              <span className="hidden max-w-[90px] truncate md:inline">{user.name}</span>
              <LogOut className="h-3 w-3 opacity-65" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
