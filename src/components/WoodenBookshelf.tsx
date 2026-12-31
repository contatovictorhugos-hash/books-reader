'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Star } from 'lucide-react';
import { normalizeBookLanguage } from '@/lib/srs';
import type { BookRecord } from '@/types/reader';

// Discreet, sober monochrome-neutral spine palettes for resting books
const SPINE_TONES = [
  { bg: '#E6E0D4', band: '#C9BFA9', text: '#2E2924', border: '#9D9281' }, // warm stone
  { bg: '#D6D1C7', band: '#B7B0A1', text: '#292521', border: '#8E8679' }, // oatmeal pebble
  { bg: '#C9C3B8', band: '#A8A092', text: '#24211D', border: '#827A6E' }, // soft taupe
  { bg: '#DDD6C7', band: '#C0B5A0', text: '#312B23', border: '#9A8E7A' }, // linen sand
  { bg: '#46433E', band: '#615C55', text: '#F2EDE4', border: '#2E2B27' }, // slate charcoal
  { bg: '#575148', band: '#736C61', text: '#F4EFE6', border: '#38342E' }, // muted umber
];

function hashTitle(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) {
    h = (h * 31 + title.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function WoodenBookshelf({
  books,
  matchingIds,
}: {
  books: BookRecord[];
  matchingIds?: Set<string>;
}) {
  const [hoveredBook, setHoveredBook] = useState<BookRecord | null>(null);

  if (books.length === 0) return null;

  const hoveredPct = hoveredBook
    ? Math.round(Math.max(0, Math.min(1, hoveredBook.overall_progress)) * 100)
    : 0;

  const volumeLabel = `${books.length} ${books.length === 1 ? 'book' : 'books'} on shelf`;

  return (
    <section className="mt-7" aria-label="Illustrated wooden bookshelf">
      {/* Shelf header & unclipped hover tooltip */}
      <div className="mb-3 flex min-h-[30px] flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: 'var(--muted)' }}
          >
            Shelf Collection
          </p>
          <span
            className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink-soft)',
            }}
          >
            {volumeLabel}
          </span>
        </div>

        {hoveredBook ? (
          <div
            className="animate-fade-up inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1 text-xs"
            style={{
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <span className="truncate font-editorial font-medium">
              {hoveredBook.title}
            </span>
            <span className="hidden truncate sm:inline" style={{ color: 'var(--muted)' }}>
              · {hoveredBook.author}
            </span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.08em]"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                color: 'var(--ink-soft)',
              }}
            >
              {normalizeBookLanguage(hoveredBook.language).toUpperCase()}
            </span>
            <span
              className="shrink-0 font-semibold tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              {hoveredPct}%
            </span>
            {typeof hoveredBook.rating === 'number' && hoveredBook.rating > 0 && (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums"
                style={{ color: 'var(--accent)' }}
                aria-label={`Rated ${hoveredBook.rating} out of 5`}
              >
                <Star
                  className="h-3 w-3"
                  style={{ fill: 'var(--accent)', color: 'var(--accent)' }}
                />
                {hoveredBook.rating}
              </span>
            )}
          </div>
        ) : (
          <p className="font-editorial text-xs italic" style={{ color: 'var(--muted)' }}>
            Hover a spine to inspect · Click to read
          </p>
        )}
      </div>

      {/* Lightly illustrated wooden bookcase frame */}
      <div
        className="relative rounded-2xl border-2 pt-7"
        style={{
          borderColor: '#6D4C32',
          backgroundColor: 'color-mix(in srgb, #E8D5BA 35%, var(--surface))',
          boxShadow: '0 8px 20px -12px rgba(72, 48, 28, 0.28)',
        }}
      >
        {/* Subtle illustrated back-wall panelling lines */}
        <div
          className="pointer-events-none absolute inset-x-3 top-3 bottom-6 rounded-t-xl opacity-30"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, transparent, transparent 46px, rgba(109, 76, 50, 0.22) 46px, rgba(109, 76, 50, 0.22) 47px)',
          }}
        />

        {/* Vertical book spines standing side by side | | | | */}
        <div className="relative flex items-end gap-1.5 overflow-x-auto no-scrollbar px-5 pb-0 pt-3 sm:gap-2 sm:px-7">
          {books.map((book) => {
            const hash = hashTitle(book.title);
            const tone = SPINE_TONES[hash % SPINE_TONES.length];
            const heightClass =
              hash % 3 === 0 ? 'h-40' : hash % 3 === 1 ? 'h-36' : 'h-44';
            const widthClass = hash % 2 === 0 ? 'w-11 sm:w-12' : 'w-10 sm:w-11';
            const isHovered = hoveredBook?.id === book.id;
            const isDimmed = matchingIds !== undefined && !matchingIds.has(book.id);
            const pct = Math.round(Math.max(0, Math.min(1, book.overall_progress)) * 100);

            return (
              <Link
                key={book.id}
                href={`/read/${book.id}`}
                onMouseEnter={() => setHoveredBook(book)}
                onMouseLeave={() =>
                  setHoveredBook((prev) => (prev?.id === book.id ? null : prev))
                }
                onFocus={() => setHoveredBook(book)}
                onBlur={() =>
                  setHoveredBook((prev) => (prev?.id === book.id ? null : prev))
                }
                aria-label={`${book.title} by ${book.author} (${pct}% read)`}
                className={`group relative flex shrink-0 flex-col items-center justify-between rounded-t-[5px] border-2 border-b-0 py-2.5 transition-all duration-200 ${heightClass} ${widthClass} ${
                  isHovered
                    ? '-translate-y-3 shadow-lg'
                    : isDimmed
                    ? 'opacity-30'
                    : 'hover:-translate-y-3'
                }`}
                style={{
                  backgroundColor: isHovered ? 'var(--accent)' : tone.bg,
                  borderColor: isHovered ? '#6D321C' : tone.border,
                  color: isHovered ? '#FCFBF8' : tone.text,
                  boxShadow: isHovered
                    ? '0 10px 18px -8px rgba(109, 50, 28, 0.55)'
                    : 'inset 3px 0 0 rgba(255, 255, 255, 0.16), inset -2px 0 0 rgba(0, 0, 0, 0.12)',
                }}
              >
                {/* Decorative top spine band */}
                <span
                  className="h-[3px] w-full opacity-80"
                  style={{
                    backgroundColor: isHovered ? 'rgba(255,255,255,0.45)' : tone.band,
                  }}
                />

                {/* Vertical title */}
                <span className="book-spine-text my-1.5 flex-1 overflow-hidden text-ellipsis whitespace-nowrap px-0.5 font-editorial text-[11px] font-medium leading-none tracking-[0.01em]">
                  {book.title}
                </span>

                {/* Bottom band + tiny reading progress dot */}
                <div className="flex w-full flex-col items-center gap-1.5">
                  <span
                    className="h-[3px] w-full opacity-80"
                    style={{
                      backgroundColor: isHovered ? 'rgba(255,255,255,0.45)' : tone.band,
                    }}
                  />
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    title={`${pct}% read`}
                    style={{
                      backgroundColor:
                        pct > 0
                          ? isHovered
                            ? '#FCFBF8'
                            : 'var(--accent)'
                          : 'transparent',
                    }}
                  />
                </div>
              </Link>
            );
          })}

          {/* Subtle illustrated bookend */}
          <div
            className="ml-1 hidden h-20 w-3 shrink-0 rounded-t-sm border-2 border-b-0 sm:block"
            style={{
              backgroundColor: '#9C714A',
              borderColor: '#5B3D24',
            }}
            aria-hidden="true"
          />
        </div>

        {/* Illustrated wooden shelf plank with hand-drawn grain & rounded lip */}
        <div
          className="relative overflow-hidden rounded-b-[14px] border-t-2"
          style={{ borderColor: '#5B3D24' }}
        >
          <div
            className="relative h-4 w-full"
            style={{
              background:
                'linear-gradient(180deg, #D9AF80 0%, #C79662 65%, #B5824E 100%)',
            }}
          >
            <svg
              viewBox="0 0 600 16"
              preserveAspectRatio="none"
              className="h-full w-full opacity-35"
              aria-hidden="true"
            >
              <path
                d="M0 5 Q90 2, 180 6 T360 5 T540 7 L600 5"
                fill="none"
                stroke="#6D4C32"
                strokeWidth="1.2"
              />
              <path
                d="M0 11 Q120 14, 240 10 T480 12 L600 10"
                fill="none"
                stroke="#6D4C32"
                strokeWidth="1"
              />
            </svg>
          </div>
          <div
            className="h-2.5 w-full"
            style={{
              background:
                'linear-gradient(180deg, #8F643D 0%, #734E2D 100%)',
            }}
          />
        </div>
      </div>
    </section>
  );
}
