'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Trash2, ArrowRight, BookOpen } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { EpubUploader } from '@/components/EpubUploader';
import type { BookRecord } from '@/types/reader';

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
      ? 'h-40 w-28 sm:h-48 sm:w-32'
      : size === 'sm'
      ? 'h-20 w-14'
      : 'aspect-[2/3] w-full';

  if (book.cover_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={book.cover_url}
        alt={book.title}
        className={`${dims} rounded-lg object-cover shadow-sm border`}
        style={{ borderColor: 'var(--border)' }}
      />
    );
  }

  return (
    <div
      className={`${dims} flex flex-col justify-between rounded-lg border p-4 shadow-sm`}
      style={{
        borderColor: 'var(--border)',
        background:
          'linear-gradient(155deg, var(--surface) 0%, var(--surface-subtle) 100%)',
      }}
    >
      <div
        className="h-1 w-8 rounded-full"
        style={{ backgroundColor: 'var(--accent)', opacity: 0.7 }}
      />
      <div>
        <p className="font-editorial line-clamp-3 text-sm font-medium leading-snug sm:text-base">
          {book.title}
        </p>
        <p
          className="mt-1.5 line-clamp-1 text-[11px] uppercase tracking-wider"
          style={{ color: 'var(--muted)' }}
        >
          {book.author}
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

      // Best-effort storage cleanup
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

  const spotlight = books.find((b) => b.last_read_at) ?? null;

  return (
    <main className="mx-auto max-w-5xl px-5 pb-24 pt-10 sm:px-8 sm:pt-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-medium tracking-tight sm:text-4xl">
            Library
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--muted)' }}>
            Read English books calmly. Click any word or select a phrase for instant Portuguese lookup.
          </p>
        </div>

        {books.length > 0 && (
          <EpubUploader
            compact
            onUploaded={(book) => setBooks((prev) => [book, ...prev])}
          />
        )}
      </div>

      {loading ? (
        <div className="mt-12 grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4">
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
      ) : books.length === 0 ? (
        <div className="mt-12">
          <EpubUploader onUploaded={(book) => setBooks([book])} />
        </div>
      ) : (
        <>
          {spotlight && (
            <section
              className="mt-10 rounded-2xl border p-6 sm:p-7"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                <Link href={`/read/${spotlight.id}`} className="shrink-0">
                  <BookCover book={spotlight} size="lg" />
                </Link>
                <div className="flex-1 min-w-0">
                  <p
                    className="text-xs font-medium uppercase tracking-widest"
                    style={{ color: 'var(--accent)' }}
                  >
                    Continue Reading
                  </p>
                  <Link href={`/read/${spotlight.id}`}>
                    <h2 className="font-editorial mt-2 text-2xl font-medium tracking-tight hover:opacity-80 sm:text-3xl">
                      {spotlight.title}
                    </h2>
                  </Link>
                  <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                    {spotlight.author}
                  </p>

                  {spotlight.description && (
                    <p
                      className="mt-3 line-clamp-2 text-sm leading-relaxed"
                      style={{ color: 'var(--muted)' }}
                    >
                      {spotlight.description}
                    </p>
                  )}

                  <div className="mt-5 max-w-sm">
                    <div
                      className="mb-1.5 flex items-center justify-between text-xs"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span>
                        Chapter {spotlight.current_chapter_index + 1} of{' '}
                        {Math.max(1, spotlight.chapter_count)}
                      </span>
                      <span>{formatProgress(spotlight.overall_progress)}</span>
                    </div>
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, Math.round(spotlight.overall_progress * 100))}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-6">
                    <Link
                      href={`/read/${spotlight.id}`}
                      className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <BookOpen className="h-4 w-4" strokeWidth={1.75} />
                      <span>Resume reading</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}

          <section className="mt-12">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
                All Books ({books.length})
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 md:grid-cols-4">
              {books.map((book) => (
                <article key={book.id} className="group flex flex-col">
                  <Link href={`/read/${book.id}`} className="block transition-transform duration-200 group-hover:-translate-y-0.5">
                    <BookCover book={book} />
                  </Link>

                  <div className="mt-3 flex-1">
                    <Link href={`/read/${book.id}`}>
                      <h3 className="font-editorial line-clamp-2 text-base font-medium leading-snug group-hover:opacity-80">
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

                  <div className="mt-3">
                    <div
                      className="h-1 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--surface-subtle)' }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.round(book.overall_progress * 100)}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                    <div
                      className="mt-1.5 flex items-center justify-between text-[11px]"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span>
                        {book.overall_progress > 0
                          ? formatProgress(book.overall_progress)
                          : `${book.chapter_count} ch · ${formatFileSize(book.file_size_bytes)}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDelete(book)}
                        disabled={deletingId === book.id}
                        aria-label={`Remove ${book.title}`}
                        className="rounded p-1 opacity-0 transition-opacity hover:opacity-100 group-hover:opacity-70 focus:opacity-100 cursor-pointer"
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
        </>
      )}
    </main>
  );
}
