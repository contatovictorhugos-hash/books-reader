'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Bookmark } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';

export function AppHeader({ initialVocabCount }: { initialVocabCount?: number }) {
  const pathname = usePathname();
  const [vocabCount, setVocabCount] = useState<number | null>(
    typeof initialVocabCount === 'number' ? initialVocabCount : null
  );

  useEffect(() => {
    let active = true;
    const loadCount = async () => {
      try {
        const supabase = getSupabaseClient();
        const { count } = await supabase
          .from('vocab_entries')
          .select('id', { count: 'exact', head: true });
        if (active && typeof count === 'number') {
          setVocabCount(count);
        }
      } catch {
        // Ignore silent badge count failures
      }
    };
    loadCount();
    return () => {
      active = false;
    };
  }, [pathname]);

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        borderColor: 'var(--border)',
        backgroundColor: 'color-mix(in srgb, var(--bg) 88%, transparent)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg text-white transition-transform group-hover:scale-105"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <BookOpen className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <span className="font-editorial text-xl font-medium tracking-tight">
            Folio
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/"
            className="rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors"
            style={{
              backgroundColor: pathname === '/' ? 'var(--surface-subtle)' : 'transparent',
              color: pathname === '/' ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            Library
          </Link>
          <Link
            href="/vocabulary"
            className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors"
            style={{
              backgroundColor:
                pathname === '/vocabulary' ? 'var(--surface-subtle)' : 'transparent',
              color: pathname === '/vocabulary' ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Vocabulary</span>
            {vocabCount !== null && vocabCount > 0 && (
              <span
                className="ml-0.5 rounded-full px-1.5 py-0.5 text-[11px] leading-none"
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
      </div>
    </header>
  );
}
