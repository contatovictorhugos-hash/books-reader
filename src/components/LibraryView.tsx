'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Trash2, X } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { EpubUploader } from '@/components/EpubUploader';
import { WoodenBookshelf } from '@/components/WoodenBookshelf';
import { normalizeBookLanguage } from '@/lib/srs';
import type { BookRecord } from '@/types/reader';

const COVER_PALETTES = [
  { bg: '#2F3E4E', band: '#F5EFE4', accent: '#C47A53', text: '#F5EFE4' },
  { bg: '#2D4739', band: '#F4EFE4', accent: '#C99B5E', text: '#F4EFE4' },
  { bg: '#84422D', band: '#F6EFE3', accent: '#E2B48D', text: '#F6EFE3' },
  { bg: '#6E5531', band: '#F6EFE3', accent: '#DEC191', text: '#F6EFE3' },
];

function getPaletteForBook(title: string) {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return COVER_PALETTES[hash % COVER_PALETTES.length];
}

function formatProgress(value: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return `${pct}%`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BookCover({ book }: { book: BookRecord }) {
  const langLabel = normalizeBookLanguage(book.language).toUpperCase();
  if (book.cover_url) {
    return (
      <div className="book-cover-frame aspect-[2/3] w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={book.cover_url}
          alt={book.title}
          className="h-full w-full object-cover"
        />
        <span
          className="absolute right-2 top-2 z-10 rounded-full px-2 py-0.5 text-[9px] font-semibold tracking-[0.1em] backdrop-blur-sm"
          style={{
            backgroundColor: 'rgba(25, 23, 20, 0.72)',
            color: '#FCFBF8',
          }}
        >
          {langLabel}
        </span>
      </div>
    );
  }

  const palette = getPaletteForBook(book.title);
  return (
    <div
      className="book-cover-frame aspect-[2/3] w-full flex flex-col justify-between"
      style={{ backgroundColor: palette.bg }}
    >
      <span
        className="absolute right-2 top-2 z-10 rounded-full px-2 py-0.5 text-[9px] font-semibold tracking-[0.1em] backdrop-blur-sm"
        style={{
          backgroundColor: 'rgba(25, 23, 20, 0.65)',
          color: '#FCFBF8',
        }}
      >
        {langLabel}
      </span>
      <div className="px-3.5 pt-4">
        <div
          className="h-[1px] w-full opacity-35"
          style={{ backgroundColor: palette.text }}
        />
        <p
          className="mt-2 truncate text-[9px] font-medium uppercase tracking-[0.22em] opacity-80"
          style={{ color: palette.text }}
        >
          {book.author}
        </p>
      </div>

      <div
        className="mx-3 mb-4 rounded-[3px] px-3 py-3.5"
        style={{ backgroundColor: palette.band }}
      >
        <div
          className="mb-2 h-[2px] w-6"
          style={{ backgroundColor: palette.accent }}
        />
        <p
          className="font-editorial line-clamp-3 text-[13px] font-medium leading-[1.2] sm:text-[15px]"
          style={{ color: '#1F1B18' }}
        >
          {book.title}
        </p>
      </div>
    </div>
  );
}

export function LibraryView() {
  const { user } = useUserSession();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!user) return;
    let active = true;

    const loadBooks = async () => {
      setLoading(true);
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('books')
          .select('*')
          .eq('user_id', user.id)
          .order('last_read_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false });

        if (!error && data && active) {
          const rows = data as BookRecord[];
          const coverPaths = rows
            .map((r) => r.cover_path)
            .filter((p): p is string => Boolean(p));

          if (coverPaths.length > 0) {
            const { data: signedList } = await supabase.storage
              .from('covers')
              .createSignedUrls(coverPaths, 3600);
            const urlMap = new Map<string, string>();
            for (const item of signedList ?? []) {
              if (item.path && item.signedUrl) {
                urlMap.set(item.path, item.signedUrl);
              }
            }
            if (active) {
              setBooks(
                rows.map((r) => ({
                  ...r,
                  cover_url: r.cover_path ? urlMap.get(r.cover_path) ?? null : null,
                }))
              );
            }
          } else {
            setBooks(rows);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadBooks();
    return () => {
      active = false;
    };
  }, [user]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q)
    );
  }, [books, search]);

  const matchingIds = useMemo(
    () => new Set(filteredBooks.map((b) => b.id)),
    [filteredBooks]
  );

  const handleDelete = async (book: BookRecord) => {
    if (!user) return;
    const confirmed = window.confirm(`Remove “${book.title}” from your library?`);
    if (!confirmed) return;

    setDeletingId(book.id);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('books')
        .delete()
        .eq('id', book.id)
        .eq('user_id', user.id);
      if (error) throw error;

      await supabase.storage.from('epubs').remove([book.epub_path]);
      if (book.cover_path) {
        await supabase.storage.from('covers').remove([book.cover_path]);
      }

      setBooks((prev) => prev.filter((b) => b.id !== book.id));
    } catch {
      window.alert('Could not delete the book. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-20 pt-10 sm:px-8 sm:pt-12">
      {loading ? (
        <div className="space-y-10">
          <div className="space-y-3">
            <div
              className="h-3 w-36 rounded animate-pulse"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            />
            <div
              className="h-10 w-56 rounded animate-pulse"
              style={{ backgroundColor: 'var(--surface-subtle)' }}
            />
          </div>
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="space-y-3 animate-pulse">
                <div
                  className="aspect-[2/3] w-full rounded-lg"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                />
                <div
                  className="h-4 w-3/4 rounded"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                />
                <div
                  className="h-3 w-1/2 rounded"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                />
              </div>
            ))}
          </div>
        </div>
      ) : books.length === 0 ? (
        <section className="animate-fade-up mx-auto max-w-3xl pt-2 sm:pt-6">
          <div className="text-center">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.22em]"
              style={{ color: 'var(--accent)' }}
            >
              {user ? `${user.name}’s Reading Room` : 'Personal Reading Room'}
            </p>
            <h1 className="font-editorial mt-3.5 text-4xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-5xl">
              Read deeply in English,{' '}
              <span className="italic" style={{ color: 'var(--accent)' }}>
                remember effortlessly.
              </span>
            </h1>
            <p
              className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed"
              style={{ color: 'var(--muted)' }}
            >
              Upload your own .epub file or start right now with a classic short story. Every book and saved word stays private to your profile.
            </p>
          </div>

          <div className="mt-9">
            <EpubUploader onUploaded={(book) => setBooks([book])} />
          </div>

          <div
            className="mt-12 grid gap-6 border-t pt-8 sm:grid-cols-3"
            style={{ borderColor: 'var(--border)' }}
          >
            {[
              {
                num: '01',
                title: 'Safe EPUB 2 & 3',
                body: 'Sanitized locally in your browser with chapters, covers, and table of contents intact.',
              },
              {
                num: '02',
                title: 'Instant lookup',
                body: 'Click a word or highlight a phrase to hear pronunciation and see PT-BR & English definitions.',
              },
              {
                num: '03',
                title: 'Living notebook',
                body: 'Every saved term keeps its original sentence so you review language inside real literature.',
              },
            ].map((item) => (
              <div key={item.num}>
                <p
                  className="font-editorial text-xs italic"
                  style={{ color: 'var(--accent)' }}
                >
                  {item.num}
                </p>
                <h2 className="mt-1.5 text-sm font-medium">{item.title}</h2>
                <p
                  className="mt-1 text-[13px] leading-relaxed"
                  style={{ color: 'var(--muted)' }}
                >
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="animate-fade-up">
          {/* Header row */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: 'var(--accent)' }}
              >
                {user?.name}’s Shelf
              </p>
              <h1 className="font-editorial mt-1.5 text-4xl font-medium tracking-[-0.025em]">
                Library
              </h1>
            </div>

            <EpubUploader
              compact
              onUploaded={(book) => setBooks((prev) => [book, ...prev])}
            />
          </div>

          {/* Search bar synced with shelf & grid */}
          <div className="relative mt-6">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or author…"
              aria-label="Search library by title or author"
              className="w-full rounded-full border py-2.5 pl-11 pr-10 text-sm outline-none transition-colors focus:border-[var(--accent)]"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink)',
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 1. Illustrated Vertical Wooden Bookshelf */}
          <WoodenBookshelf
            books={books}
            matchingIds={search.trim() ? matchingIds : undefined}
          />

          {/* 2. Kindle-style Grid */}
          <section className="mt-14" aria-label="Kindle-style library grid">
            <div
              className="mb-7 flex items-baseline justify-between border-b pb-3"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: 'var(--muted)' }}
              >
                {search.trim() ? 'Search Results' : 'All Volumes'}
              </h2>
              <span
                className="font-editorial text-sm italic tabular-nums"
                style={{ color: 'var(--muted)' }}
              >
                {filteredBooks.length}{' '}
                {filteredBooks.length === 1 ? 'book' : 'books'}
              </span>
            </div>

            {filteredBooks.length === 0 ? (
              <div className="editorial-card rounded-3xl px-6 py-14 text-center">
                <p className="font-editorial text-2xl font-medium">
                  No books match “{search}”
                </p>
                <p className="mt-1.5 text-sm" style={{ color: 'var(--muted)' }}>
                  Try searching with a different title or author name.
                </p>
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-5 rounded-full border px-4 py-2 text-xs font-medium cursor-pointer hover:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                  }}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 md:grid-cols-4">
                {filteredBooks.map((book) => {
                  const pct = Math.round(
                    Math.max(0, Math.min(1, book.overall_progress)) * 100
                  );
                  return (
                    <article
                      key={book.id}
                      className="editorial-card group flex flex-col rounded-2xl p-3.5 transition-all duration-200 hover:-translate-y-1"
                    >
                      <Link href={`/read/${book.id}`} className="block">
                        <BookCover book={book} />
                      </Link>

                      <div className="mt-4 flex-1 px-0.5">
                        <Link href={`/read/${book.id}`}>
                          <h3 className="font-editorial line-clamp-2 text-[16px] font-medium leading-snug transition-opacity group-hover:opacity-75">
                            {book.title}
                          </h3>
                        </Link>
                        <p
                          className="mt-1 line-clamp-1 text-xs"
                          style={{ color: 'var(--muted)' }}
                        >
                          {book.author}
                        </p>
                      </div>

                      <div className="mt-4 px-0.5">
                        <div
                          className="h-[3px] w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: 'var(--accent)',
                            }}
                          />
                        </div>
                        <div
                          className="mt-2.5 flex items-center justify-between gap-2 text-[11px] tabular-nums"
                          style={{ color: 'var(--muted)' }}
                        >
                          <span className="truncate">
                            {pct > 0
                              ? `${formatProgress(book.overall_progress)} read`
                              : `${book.chapter_count} ch · ${formatFileSize(book.file_size_bytes)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDelete(book)}
                            disabled={deletingId === book.id}
                            aria-label={`Remove ${book.title}`}
                            className="shrink-0 rounded-full p-1 opacity-50 transition-opacity hover:opacity-100 cursor-pointer"
                            style={{ color: 'var(--muted)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
