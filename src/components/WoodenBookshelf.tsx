'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { BookRecord } from '@/types/reader';

const SPINE_PALETTES = [
  { bg: '#2F3E4E', band: '#F4EDE0', accent: '#C47A53', text: '#F4EDE0' },
  { bg: '#2D4739', band: '#F3ECE0', accent: '#C99B5E', text: '#F3ECE0' },
  { bg: '#7E3E2A', band: '#F6EEE1', accent: '#E2B48D', text: '#F6EEE1' },
  { bg: '#5E4627', band: '#F5EDE0', accent: '#DFBE8A', text: '#F5EDE0' },
  { bg: '#4E3A4A', band: '#F4ECE2', accent: '#D6A199', text: '#F4ECE2' },
];

function hashTitle(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) {
    h = (h * 31 + title.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function WoodenBookshelf({ books }: { books: BookRecord[] }) {
  const [hoveredBook, setHoveredBook] = useState<BookRecord | null>(null);

  if (books.length === 0) return null;

  const hoveredPct = hoveredBook
    ? Math.round(Math.max(0, Math.min(1, hoveredBook.overall_progress)) * 100)
    : 0;

  return (
    <section className="mt-9" aria-label="Wooden bookshelf">
      <div className="mb-3 flex min-h-[28px] items-center justify-between gap-3">
        <p
          className="text-[11px] font-semibold uppercase tracking-[0.2em]"
          style={{ color: 'var(--muted)' }}
        >
          Bookshelf
        </p>

        {hoveredBook ? (
          <div
            className="animate-fade-up inline-flex max-w-[70%] items-center gap-2 rounded-full border px-3 py-1 text-xs"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <span className="truncate font-editorial font-medium">
              {hoveredBook.title}
            </span>
            <span className="hidden truncate sm:inline" style={{ color: 'var(--muted)' }}>
              {hoveredBook.author}
            </span>
            <span
              className="shrink-0 font-semibold tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              {hoveredPct}%
            </span>
          </div>
        ) : (
          <p className="font-editorial text-xs italic" style={{ color: 'var(--muted)' }}>
            Hover to inspect · Click to read
          </p>
        )}
      </div>

      {/* Wooden bookcase container */}
      <div
        className="relative rounded-2xl border px-4 pt-8 pb-0 sm:px-7"
        style={{
          borderColor: 'color-mix(in srgb, #5A3B24 38%, var(--border))',
          background:
            'linear-gradient(180deg, rgba(60, 41, 27, 0.2) 0%, rgba(44, 29, 18, 0.34) 72%, rgba(30, 19, 11, 0.45) 100%), var(--surface-subtle)',
          boxShadow: 'inset 0 12px 26px -14px rgba(0, 0, 0, 0.35), var(--shadow-card)',
        }}
      >
        {/* Row of upright books */}
        <div className="flex items-end gap-3 overflow-x-auto no-scrollbar pb-0 pt-3 sm:gap-4">
          {books.map((book) => {
            const hash = hashTitle(book.title);
            const palette = SPINE_PALETTES[hash % SPINE_PALETTES.length];
            const heightClass =
              hash % 3 === 0 ? 'h-40 sm:h-44' : hash % 3 === 1 ? 'h-36 sm:h-40' : 'h-44 sm:h-48';
            const isHovered = hoveredBook?.id === book.id;
            const pct = Math.round(Math.max(0, Math.min(1, book.overall_progress)) * 100);

            return (
              <div
                key={book.id}
                className="relative shrink-0"
                onMouseEnter={() => setHoveredBook(book)}
                onMouseLeave={() =>
                  setHoveredBook((prev) => (prev?.id === book.id ? null : prev))
                }
              >
                <Link
                  href={`/read/${book.id}`}
                  aria-label={`Open ${book.title}`}
                  title={`${book.title} — ${book.author} (${pct}%)`}
                  className={`book-cover-frame block w-24 sm:w-28 ${heightClass} rounded-b-[2px] rounded-t-[6px] transition-all duration-200 ${
                    isHovered ? '-translate-y-2.5 ring-2 ring-[var(--accent)]' : ''
                  }`}
                  style={{ backgroundColor: palette.bg }}
                >
                  {book.cover_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={book.cover_url}
                      alt={book.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full flex-col justify-between p-2.5">
                      <div
                        className="h-[1px] w-full opacity-40"
                        style={{ backgroundColor: palette.text }}
                      />
                      <div
                        className="rounded-[2px] px-2 py-2"
                        style={{ backgroundColor: palette.band }}
                      >
                        <p
                          className="font-editorial line-clamp-3 text-[11px] font-medium leading-tight"
                          style={{ color: '#1C1917' }}
                        >
                          {book.title}
                        </p>
                      </div>
                      <p
                        className="truncate text-[8px] uppercase tracking-[0.18em] opacity-75"
                        style={{ color: palette.text }}
                      >
                        {book.author}
                      </p>
                    </div>
                  )}

                  {pct > 0 && (
                    <div
                      className="absolute bottom-0 left-0 right-0 h-[3px]"
                      style={{ backgroundColor: 'rgba(0,0,0,0.35)' }}
                    >
                      <div
                        className="h-full"
                        style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                      />
                    </div>
                  )}
                </Link>
              </div>
            );
          })}
        </div>

        {/* Wooden plank surface + beveled front edge */}
        <div className="relative -mx-4 overflow-hidden rounded-b-2xl sm:-mx-7">
          <div
            className="h-3.5 w-full"
            style={{
              background:
                'linear-gradient(180deg, #9C6E44 0%, #815532 55%, #6B4426 100%)',
              boxShadow: 'inset 0 2px 3px rgba(255, 232, 200, 0.28)',
            }}
          />
          <div
            className="h-2.5 w-full"
            style={{
              background:
                'linear-gradient(180deg, #5A381E 0%, #3E2614 100%)',
              boxShadow: '0 6px 14px rgba(0, 0, 0, 0.28)',
            }}
          />
        </div>
      </div>
    </section>
  );
}
