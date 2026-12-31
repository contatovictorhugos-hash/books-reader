'use client';

import { Bookmark, ChevronLeft, ChevronRight, CloudOff, RotateCw } from 'lucide-react';
import type { SyncStatus } from '@/hooks/useReadingActivity';

interface ReaderFooterProps {
  canGoPrevPage: boolean;
  canGoNextPage: boolean;
  isTwoPage: boolean;
  currentPageStart: number;
  currentPageEnd: number;
  totalPages: number;
  chapterIndex: number;
  totalChapters: number;
  chapterVocabCount: number;
  syncStatus: SyncStatus;
  onPrevPage: () => void;
  onNextPage: () => void;
  onReviewChapterVocab: () => void;
  onRetrySync: () => void;
}

export function ReaderFooter({
  canGoPrevPage,
  canGoNextPage,
  isTwoPage,
  currentPageStart,
  currentPageEnd,
  totalPages,
  chapterIndex,
  totalChapters,
  chapterVocabCount,
  syncStatus,
  onPrevPage,
  onNextPage,
  onReviewChapterVocab,
  onRetrySync,
}: ReaderFooterProps) {
  return (
    <footer
      className="z-20 shrink-0 border-t"
      style={{
        borderColor: 'color-mix(in srgb, var(--border) 75%, transparent)',
        backgroundColor: 'var(--bg)',
      }}
    >
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 text-xs sm:px-6">
        <button
          type="button"
          disabled={!canGoPrevPage}
          onClick={onPrevPage}
          aria-label="Previous page"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-opacity hover:opacity-75 disabled:opacity-30 cursor-pointer"
          style={{ color: 'var(--ink-soft)' }}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate tabular-nums" style={{ color: 'var(--muted)' }}>
            {isTwoPage && currentPageEnd > currentPageStart
              ? `Pages ${currentPageStart}–${currentPageEnd} of ${totalPages}`
              : `Page ${currentPageStart} of ${totalPages}`}{' '}
            · Chapter {chapterIndex + 1} of {totalChapters}
          </span>

          {syncStatus === 'error' && (
            <button
              type="button"
              onClick={onRetrySync}
              aria-label="Retry syncing reading progress"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              <CloudOff className="h-3 w-3" />
              <span className="hidden sm:inline">Sync pending</span>
              <RotateCw className="h-2.5 w-2.5" />
            </button>
          )}

          {chapterVocabCount > 0 && syncStatus !== 'error' && (
            <button
              type="button"
              onClick={onReviewChapterVocab}
              className="hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              <Bookmark className="h-3 w-3" />
              <span>Review {chapterVocabCount} chapter</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={!canGoNextPage}
          onClick={onNextPage}
          aria-label="Next page"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-opacity hover:opacity-75 disabled:opacity-30 cursor-pointer"
          style={{ color: 'var(--ink-soft)' }}
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </footer>
  );
}
