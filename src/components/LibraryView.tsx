'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Trash2, ArrowRight, BookOpen } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { EpubUploader } from '@/components/EpubUploader';
import type { BookRecord } from '@/types/reader';

const COVER_PALETTES = [
  { bg: '#2F3E4E', band: '#F5EFE4', accent: '#C47A53', text: '#F5EFE4' }, // Slate Navy
  { bg: '#2D4739', band: '#F4EFE4', accent: '#C99B5E', text: '#F4EFE4' }, // Deep Forest
  { bg: '#84422D', band: '#F6EFE3', accent: '#E2B48D', text: '#F6EFE3' }, // Terracotta
  { bg: '#6E5531', band: '#F6EFE3', accent: '#DEC191', text: '#F6EFE3' }, // Warm Ochre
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

function BookCover({ book, size = 'md' }: { book: BookRecord; size?: 'sm' | 'md' | 'lg' }) {
  const dims =
    size === 'lg'
      ? 'h-48 w-32 sm:h-56 sm:w-38'
      : size === 'sm'
      ? 'h-20 w-14'
      : 'aspect-[2/3] w-full';

  if (book.cover_url) {
    return (
      <div className={`book-cover-frame ${dims}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={book.cover_url}
          alt={book.title}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  // Penguin Classics / Faber-inspired typographic cover
  const palette = getPaletteForBook(book.title);
  return (
    <div
      className={`book-cover-frame ${dims} flex flex-col justify-between`}
      style={{ backgroundColor: palette.bg }}
    >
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
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadBooks = async () => {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('books')
          .select('*')
          .order('last_read_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false });

        if (!error && data && active) {
          setBooks(data as BookRecord[]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadBooks();
    return () => {
      active = false;
    };
  }, []);

  const handleDelete = async (book: BookRecord) => {
    const confirmed = window.confirm(`Remove “${book.title}” from your library?`);
    if (!confirmed) return;

    setDeletingId(book.id);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('books').delete().eq('id', book.id);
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

  const spotlight = books.find((b) => b.last_read_at) ?? books[0] ?? null;

  return (
    <main className="mx-auto max-w-5xl px-5 pb-28 pt-10 sm:px-8 sm:pt-14">
      {loading ? (
        <div className="space-y-12">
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
          <div className="grid grid-cols-2 gap-7 sm:grid-cols-3 md:grid-cols-4">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="space-y-3.5 animate-pulse">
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
        /* Editorial Anthropic-style empty state */
        <section className="animate-fade-up mx-auto max-w-3xl pt-4 sm:pt-10">
          <div className="text-center">
            <p
              className="text-[11px] font-semibold uppercase tracking-[0.22em]"
              style={{ color: 'var(--accent)' }}
            >
              Personal Reading Room
            </p>
            <h1 className="font-editorial mt-4 text-4xl font-medium leading-[1.08] tracking-[-0.025em] sm:text-[54px]">
              Read deeply in English,{' '}
              <span className="italic" style={{ color: 'var(--accent)' }}>
                remember effortlessly.
              </span>
            </h1>
            <p
              className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed sm:text-base"
              style={{ color: 'var(--muted)' }}
            >
              A quiet space for your .epub books. Tap any word or phrase for instant Portuguese meaning, audio pronunciation, and context-saved vocabulary.
            </p>
          </div>

          <div className="mt-10">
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
                body: 'Click a word or highlight a phrase to hear pronunciation and see meaning in PT-BR & English.',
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
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: 'var(--accent)' }}
              >
                Your Shelf
              </p>
              <h1 className="font-editorial mt-1.5 text-4xl font-medium tracking-[-0.025em] sm:text-[44px]">
                Library
              </h1>
            </div>

            <EpubUploader
              compact
              onUploaded={(book) => setBooks((prev) => [book, ...prev])}
            />
          </div>

          {/* Spotlight Card */}
          {spotlight && (
            <section className="editorial-card mt-9 rounded-3xl p-6 sm:p-9">
              <div className="flex flex-col gap-7 sm:flex-row sm:items-center sm:gap-10">
                <Link
                  href={`/read/${spotlight.id}`}
                  className="shrink-0 self-start transition-transform duration-300 hover:-translate-y-1"
                >
                  <BookCover book={spotlight} size="lg" />
                </Link>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.18em]"
                      style={{ color: 'var(--muted)' }}
                    >
                      {spotlight.last_read_at ? 'Continue Reading' : 'Ready to Begin'}
                    </p>
                  </div>

                  <Link href={`/read/${spotlight.id}`}>
                    <h2 className="font-editorial mt-2.5 text-3xl font-medium leading-[1.12] tracking-[-0.02em] transition-opacity hover:opacity-75 sm:text-[36px]">
                      {spotlight.title}
                    </h2>
                  </Link>
                  <p className="mt-1.5 text-sm font-medium" style={{ color: 'var(--muted)' }}>
                    {spotlight.author}
                  </p>

                  {spotlight.description && (
                    <p
                      className="mt-4 line-clamp-2 max-w-xl font-editorial text-[16px] leading-relaxed"
                      style={{ color: 'var(--ink-soft)' }}
                    >
                      {spotlight.description}
                    </p>
                  )}

                  <div className="mt-6 max-w-sm">
                    <div
                      className="mb-2 flex items-center justify-between text-xs tabular-nums"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span>
                        Chapter {spotlight.current_chapter_index + 1} of{' '}
                        {Math.max(1, spotlight.chapter_count)}
                      </span>
                      <span>{formatProgress(spotlight.overall_progress)}</span>
                    </div>
                    <div
                      className="h-[3px] w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            spotlight.overall_progress > 0 ? 3 : 0,
                            Math.round(spotlight.overall_progress * 100)
                          )}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-7">
                    <Link
                      href={`/read/${spotlight.id}`}
                      className="group/btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium transition-all hover:opacity-90 active:scale-[0.98]"
                      style={{
                        backgroundColor: 'var(--ink)',
                        color: 'var(--bg)',
                      }}
                    >
                      <BookOpen className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>{spotlight.last_read_at ? 'Resume reading' : 'Start reading'}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5"
                        strokeWidth={1.85}
                      />
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Bookshelf grid */}
          <section className="mt-14">
            <div
              className="mb-7 flex items-baseline justify-between border-b pb-3"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2
                className="text-[11px] font-semibold uppercase tracking-[0.2em]"
                style={{ color: 'var(--muted)' }}
              >
                All Books
              </h2>
              <span
                className="font-editorial text-sm italic tabular-nums"
                style={{ color: 'var(--muted)' }}
              >
                {books.length} {books.length === 1 ? 'volume' : 'volumes'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-7 gap-y-12 sm:grid-cols-3 md:grid-cols-4">
              {books.map((book) => (
                <article key={book.id} className="group flex flex-col">
                  <Link
                    href={`/read/${book.id}`}
                    className="block transition-transform duration-300 group-hover:-translate-y-1.5"
                  >
                    <BookCover book={book} />
                  </Link>

                  <div className="mt-4 flex-1">
                    <Link href={`/read/${book.id}`}>
                      <h3 className="font-editorial line-clamp-2 text-[17px] font-medium leading-snug transition-opacity group-hover:opacity-75">
                        {book.title}
                      </h3>
                    </Link>
                    <p
                      className="mt-0.5 line-clamp-1 text-xs"
                      style={{ color: 'var(--muted)' }}
                    >
                      {book.author}
                    </p>
                  </div>

                  <div className="mt-3.5">
                    <div
                      className="h-[2px] w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round(book.overall_progress * 100)}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                    <div
                      className="mt-2 flex items-center justify-between text-[11px] tabular-nums"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span>
                        {book.overall_progress > 0
                          ? `${formatProgress(book.overall_progress)} read`
                          : `${book.chapter_count} ch · ${formatFileSize(book.file_size_bytes)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDelete(book)}
                        disabled={deletingId === book.id}
                        aria-label={`Remove ${book.title}`}
                        className="rounded-full p-1 opacity-0 transition-opacity hover:opacity-100 group-hover:opacity-65 focus:opacity-100 cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
