'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';

export type SyncStatus = 'idle' | 'saving' | 'error';

export function useReadingActivity(bookId: string, userId: string | undefined) {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');

  const pendingPagesRef = useRef(0);
  const pendingChaptersRef = useRef(0);
  const visitedChaptersRef = useRef<Set<number>>(new Set());
  const sessionTickRef = useRef(0);
  const activityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProgressRef = useRef<{
    chapterIndex: number;
    ratio: number;
    chapterCount: number;
  } | null>(null);

  const resetSessionTick = useCallback(() => {
    sessionTickRef.current = Date.now();
  }, []);

  const persistProgress = useCallback(
    async (chapterIndex: number, ratioInChapter: number, chapterCount: number) => {
      if (chapterCount <= 0 || !userId) return;
      const clamped = Math.max(0, Math.min(1, ratioInChapter));
      const overall = Math.min(1, (chapterIndex + clamped) / chapterCount);
      lastProgressRef.current = { chapterIndex, ratio: clamped, chapterCount };

      try {
        setSyncStatus('saving');
        const supabase = getSupabaseClient();
        const { error } = await supabase
          .from('books')
          .update({
            current_chapter_index: chapterIndex,
            scroll_progress: clamped,
            overall_progress: overall,
            last_read_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookId)
          .eq('user_id', userId);
        if (error) throw error;
        setSyncStatus('idle');
      } catch {
        setSyncStatus('error');
      }
    },
    [bookId, userId]
  );

  const flushReadingActivity = useCallback(async () => {
    if (!userId) return;
    const now = Date.now();
    const last = sessionTickRef.current || now;
    const elapsedMinutes = Math.min(10, Math.max(0, (now - last) / 60000));
    sessionTickRef.current = now;

    const pages = pendingPagesRef.current;
    const chapters = pendingChaptersRef.current;
    pendingPagesRef.current = 0;
    pendingChaptersRef.current = 0;

    if (pages === 0 && chapters === 0 && elapsedMinutes < 0.15) return;
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc('log_reading_activity', {
        p_book_id: bookId,
        p_pages: Math.min(50, pages),
        p_chapters: Math.min(10, chapters),
        p_minutes: Math.round(elapsedMinutes * 100) / 100,
      });
      if (error) throw error;
      setSyncStatus((prev) => (prev === 'error' ? 'idle' : prev));
    } catch {
      // Restore pending deltas so retry can flush them cleanly
      pendingPagesRef.current += pages;
      pendingChaptersRef.current += chapters;
      setSyncStatus('error');
    }
  }, [bookId, userId]);

  const scheduleActivityFlush = useCallback(() => {
    if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    activityTimerRef.current = setTimeout(() => {
      void flushReadingActivity();
    }, 3500);
  }, [flushReadingActivity]);

  const recordPageTurn = useCallback(
    (deltaPages: number) => {
      pendingPagesRef.current += Math.max(1, deltaPages);
      scheduleActivityFlush();
    },
    [scheduleActivityFlush]
  );

  const recordChapterVisit = useCallback(
    (index: number) => {
      if (!visitedChaptersRef.current.has(index)) {
        visitedChaptersRef.current.add(index);
        if (visitedChaptersRef.current.size > 1) {
          pendingChaptersRef.current += 1;
          scheduleActivityFlush();
        }
      }
    },
    [scheduleActivityFlush]
  );

  const scheduleProgressSave = useCallback(
    (chapterIndex: number, ratio: number, chapterCount: number) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      lastProgressRef.current = { chapterIndex, ratio, chapterCount };
      saveTimerRef.current = setTimeout(() => {
        void persistProgress(chapterIndex, ratio, chapterCount);
      }, 900);
    },
    [persistProgress]
  );

  const retrySync = useCallback(() => {
    if (lastProgressRef.current) {
      const { chapterIndex, ratio, chapterCount } = lastProgressRef.current;
      void persistProgress(chapterIndex, ratio, chapterCount);
    }
    void flushReadingActivity();
  }, [persistProgress, flushReadingActivity]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    };
  }, []);

  return {
    syncStatus,
    resetSessionTick,
    persistProgress,
    flushReadingActivity,
    recordPageTurn,
    recordChapterVisit,
    scheduleProgressSave,
    retrySync,
  };
}
