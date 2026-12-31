'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Headphones,
  List,
  Maximize2,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { ReadingMode } from '@/types/reader';

interface ReaderToolbarProps {
  bookTitle: string;
  chapterTitle: string;
  chapterIndex: number;
  totalChapters: number;
  readingMode: ReadingMode;
  ttsOpen: boolean;
  searchOpen: boolean;
  tocOpen: boolean;
  settingsOpen: boolean;
  vocabOpen: boolean;
  vocabCount: number;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onSetReadingMode: (mode: ReadingMode) => void;
  onToggleAudio: () => void;
  onOpenSearch: () => void;
  onEnterFocus: () => void;
  onOpenToc: () => void;
  onToggleSettings: () => void;
  onOpenVocab: () => void;
}

export function ReaderToolbar({
  bookTitle,
  chapterTitle,
  chapterIndex,
  totalChapters,
  readingMode,
  ttsOpen,
  searchOpen,
  tocOpen,
  settingsOpen,
  vocabOpen,
  vocabCount,
  onPrevChapter,
  onNextChapter,
  onSetReadingMode,
  onToggleAudio,
  onOpenSearch,
  onEnterFocus,
  onOpenToc,
  onToggleSettings,
  onOpenVocab,
}: ReaderToolbarProps) {
  return (
    <header
      className="z-20 shrink-0 border-b backdrop-blur-xl"
      style={{
        borderColor: 'color-mix(in srgb, var(--border) 75%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)',
      }}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href="/"
            aria-label="Back to library"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:opacity-75"
            style={{ color: 'var(--muted)' }}
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div className="min-w-0 pl-0.5 pr-2">
            <p className="truncate font-editorial text-[14px] font-medium leading-tight sm:text-[15px]">
              {bookTitle}
            </p>
            <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
              {chapterTitle}
            </p>
          </div>

          <div
            className="hidden items-center gap-0.5 rounded-full border p-0.5 lg:flex"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
          >
            <button
              type="button"
              disabled={chapterIndex <= 0}
              onClick={onPrevChapter}
              aria-label="Previous chapter"
              title="Previous chapter (Shift+← or [)"
              className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:opacity-80 disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--ink-soft)' }}
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={chapterIndex >= totalChapters - 1}
              onClick={onNextChapter}
              aria-label="Next chapter"
              title="Next chapter (Shift+→ or ])"
              className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:opacity-80 disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--ink-soft)' }}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <div
            className="mr-1 hidden items-center rounded-full border p-0.5 md:flex"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
            role="group"
            aria-label="Reading mode"
          >
            <button
              type="button"
              onClick={() => onSetReadingMode('kindle')}
              aria-label="Single page Kindle mode"
              title="Kindle mode (1 page)"
              className="flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  readingMode === 'kindle' ? 'var(--surface-subtle)' : 'transparent',
                color: readingMode === 'kindle' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => onSetReadingMode('book')}
              aria-label="Open Book two-page mode"
              title="Open Book mode (2 pages)"
              className="flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  readingMode === 'book' ? 'var(--surface-subtle)' : 'transparent',
                color: readingMode === 'book' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleAudio}
            aria-label="Read current page aloud"
            title="Listen to current page"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: ttsOpen ? 'var(--accent-soft)' : 'transparent',
              color: ttsOpen ? 'var(--accent)' : 'var(--ink)',
            }}
          >
            <Headphones className="h-4 w-4" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search inside book"
            title="Search inside book (/)"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: searchOpen ? 'var(--surface-subtle)' : 'transparent',
              color: 'var(--ink)',
            }}
          >
            <Search className="h-4 w-4" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={onEnterFocus}
            aria-label="Enter focus mode"
            title="Focus mode (F)"
            className="hidden h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer sm:flex"
            style={{ color: 'var(--ink)' }}
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={onOpenToc}
            aria-label="Open table of contents"
            title="Table of contents (T)"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: tocOpen ? 'var(--surface-subtle)' : 'transparent',
              color: 'var(--ink)',
            }}
          >
            <List className="h-4 w-4" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={onToggleSettings}
            aria-label="Open reading studio"
            title="Reading studio"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: settingsOpen ? 'var(--surface-subtle)' : 'transparent',
              color: 'var(--ink)',
            }}
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={onOpenVocab}
            aria-label="Open book vocabulary"
            title="Saved vocabulary"
            className="relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
            style={{
              backgroundColor: vocabOpen ? 'var(--surface-subtle)' : 'transparent',
              color: 'var(--ink)',
            }}
          >
            <Bookmark className="h-4 w-4" strokeWidth={1.7} />
            {vocabCount > 0 && (
              <span
                className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {vocabCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
