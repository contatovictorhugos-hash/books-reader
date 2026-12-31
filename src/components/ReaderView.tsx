'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  List,
  SlidersHorizontal,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  Volume2,
  Minus,
  Plus,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { EpubReaderEngine } from '@/lib/epub';
import { extractLookupFromMouseUp, speakEnglish, type SelectedLookup } from '@/lib/selection';
import {
  DEFAULT_PREFERENCES,
  applyThemeAttribute,
  fetchRemotePreferences,
  loadLocalPreferences,
  saveRemotePreferences,
} from '@/lib/preferences';
import { LookupPopover } from '@/components/LookupPopover';
import type {
  BookRecord,
  LoadedChapter,
  ReaderFontFamily,
  ReaderPreferences,
  ReaderTheme,
  TocItem,
  VocabEntry,
} from '@/types/reader';

function getFontFamilyCss(family: ReaderFontFamily): string {
  switch (family) {
    case 'georgia':
      return 'Georgia, "Times New Roman", serif';
    case 'sans':
      return 'var(--font-sans), ui-sans-serif, system-ui, sans-serif';
    default:
      return 'var(--font-serif), Georgia, serif';
  }
}

export function ReaderView({ bookId }: { bookId: string }) {
  const searchParams = useSearchParams();
  const requestedChapterParam = searchParams.get('chapter');

  const engineRef = useRef<EpubReaderEngine | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoringScrollRef = useRef(false);

  const [book, setBook] = useState<BookRecord | null>(null);
  const [chapter, setChapter] = useState<LoadedChapter | null>(null);
  const [totalChapters, setTotalChapters] = useState(1);
  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [chapterLoading, setChapterLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<ReaderPreferences>(() =>
    typeof window === 'undefined' ? DEFAULT_PREFERENCES : loadLocalPreferences()
  );
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);

  const [lookup, setLookup] = useState<SelectedLookup | null>(null);
  const [bookVocab, setBookVocab] = useState<VocabEntry[]>([]);
  const [scrollPct, setScrollPct] = useState(0);

  // Sync theme attribute and fetch remote preferences
  useEffect(() => {
    applyThemeAttribute(prefs.theme);
  }, [prefs.theme]);

  useEffect(() => {
    let active = true;
    void fetchRemotePreferences().then((remote) => {
      if (active) {
        setPrefs(remote);
        applyThemeAttribute(remote.theme);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<ReaderPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      applyThemeAttribute(next.theme);
      void saveRemotePreferences(next);
      return next;
    });
  }, []);

  const loadBookVocab = useCallback(async () => {
    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from('vocab_entries')
      .select('*')
      .eq('book_id', bookId)
      .order('created_at', { ascending: false });
    if (data) setBookVocab(data as VocabEntry[]);
  }, [bookId]);

  const persistProgress = useCallback(
    async (chapterIndex: number, scrollProgress: number, totalChapters: number) => {
      if (totalChapters <= 0) return;
      const clampedScroll = Math.max(0, Math.min(1, scrollProgress));
      const overall = Math.min(1, (chapterIndex + clampedScroll) / totalChapters);
      try {
        const supabase = getSupabaseClient();
        await supabase
          .from('books')
          .update({
            current_chapter_index: chapterIndex,
            scroll_progress: clampedScroll,
            overall_progress: overall,
            last_read_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookId);
      } catch {
        // Ignore transient network failures
      }
    },
    [bookId]
  );

  const openChapter = useCallback(
    async (index: number, restoreScroll = 0) => {
      const engine = engineRef.current;
      if (!engine) return;

      setChapterLoading(true);
      setLookup(null);
      try {
        const loaded = await engine.loadChapter(index);
        setChapter(loaded);
        restoringScrollRef.current = true;

        requestAnimationFrame(() => {
          const maxScroll =
            document.documentElement.scrollHeight - window.innerHeight;
          const targetY = restoreScroll > 0 && maxScroll > 0 ? maxScroll * restoreScroll : 0;
          window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
          setScrollPct(restoreScroll);
          setTimeout(() => {
            restoringScrollRef.current = false;
          }, 120);
        });

        void persistProgress(loaded.index, restoreScroll, engine.chapterCount);
      } finally {
        setChapterLoading(false);
      }
    },
    [persistProgress]
  );

  // Initial load: book metadata -> EPUB buffer -> engine -> initial chapter
  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const supabase = getSupabaseClient();
        const { data: bookData, error: bookErr } = await supabase
          .from('books')
          .select('*')
          .eq('id', bookId)
          .single();

        if (bookErr || !bookData) {
          throw new Error('Book not found.');
        }

        const record = bookData as BookRecord;
        if (!active) return;
        setBook(record);

        const { data: fileBlob, error: dlErr } = await supabase.storage
          .from('epubs')
          .download(record.epub_path);

        if (dlErr || !fileBlob) {
          throw new Error('Could not download the EPUB file from storage.');
        }

        const buffer = await fileBlob.arrayBuffer();
        const engine = await EpubReaderEngine.fromArrayBuffer(buffer);
        if (!active) {
          engine.revokeAssetUrls();
          return;
        }
        engineRef.current = engine;
        setTotalChapters(engine.chapterCount);
        setTocItems(engine.toc);

        const parsedRequested =
          requestedChapterParam !== null ? Number.parseInt(requestedChapterParam, 10) : NaN;
        const hasRequested =
          !Number.isNaN(parsedRequested) &&
          parsedRequested >= 0 &&
          parsedRequested < engine.chapterCount;

        const startChapter = hasRequested
          ? parsedRequested
          : Math.min(record.current_chapter_index ?? 0, engine.chapterCount - 1);
        const startScroll = hasRequested ? 0 : record.scroll_progress ?? 0;

        await openChapter(startChapter, startScroll);
        void loadBookVocab();
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to open book.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      engineRef.current?.revokeAssetUrls();
      engineRef.current = null;
    };
  }, [bookId, requestedChapterParam, openChapter, loadBookVocab]);

  // Track scroll progress & debounced save
  useEffect(() => {
    const onScroll = () => {
      if (restoringScrollRef.current || !chapter || !engineRef.current) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 1;
      setScrollPct(ratio);

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const currentChapterIdx = chapter.index;
      const totalChapters = engineRef.current.chapterCount;
      saveTimerRef.current = setTimeout(() => {
        void persistProgress(currentChapterIdx, ratio, totalChapters);
      }, 1500);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && chapter && engineRef.current) {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 1;
        void persistProgress(chapter.index, ratio, engineRef.current.chapterCount);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [chapter, persistProgress]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'Escape') {
        setLookup(null);
        setTocOpen(false);
        setSettingsOpen(false);
        setVocabOpen(false);
      } else if (e.key === 'ArrowLeft' && chapter && chapter.index > 0 && !lookup) {
        void openChapter(chapter.index - 1, 0);
      } else if (
        e.key === 'ArrowRight' &&
        chapter &&
        engineRef.current &&
        chapter.index < engineRef.current.chapterCount - 1 &&
        !lookup
      ) {
        void openChapter(chapter.index + 1, 0);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chapter, lookup, openChapter]);

  // Close lookup popover when clicking outside
  useEffect(() => {
    if (!lookup) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-lookup-popover="true"]')) return;
      if (articleRef.current?.contains(target)) return;
      setLookup(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [lookup]);

  const handleArticleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    const internalLink = target?.closest('a[data-epub-href]') as HTMLAnchorElement | null;
    if (internalLink && chapter && engineRef.current) {
      e.preventDefault();
      const href = internalLink.getAttribute('data-epub-href');
      if (href) {
        const idx = engineRef.current.resolveHrefToChapterIndex(chapter.href, href);
        if (idx !== null) {
          void openChapter(idx, 0);
        }
      }
    }
  };

  const handleArticleMouseUp = (e: React.MouseEvent<HTMLElement>) => {
    if (!articleRef.current) return;
    setSettingsOpen(false);
    const extracted = extractLookupFromMouseUp(e.nativeEvent, articleRef.current);
    if (extracted) {
      setLookup(extracted);
    } else {
      setLookup(null);
    }
  };

  const overallProgress = chapter
    ? Math.min(1, (chapter.index + scrollPct) / Math.max(1, totalChapters))
    : book?.overall_progress ?? 0;

  const savedSet = new Set(bookVocab.map((v) => v.normalized_term));

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--accent)' }} />
        <p className="font-editorial text-lg">Opening your book…</p>
        <p className="text-xs" style={{ color: 'var(--muted)' }}>
          Preparing chapters safely in your browser.
        </p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-editorial text-2xl">{error ?? 'Book not found'}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to library
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimal sticky reader header */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'color-mix(in srgb, var(--bg) 90%, transparent)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-1 min-w-0">
            <Link
              href="/"
              aria-label="Back to library"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:opacity-75"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0 pl-1">
              <p className="truncate font-editorial text-sm font-medium leading-tight sm:text-base">
                {book.title}
              </p>
              <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                {chapter?.title ?? `Chapter 1`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setTocOpen(true);
                setSettingsOpen(false);
                setVocabOpen(false);
              }}
              aria-label="Table of contents"
              title="Table of contents"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
              style={{
                backgroundColor: tocOpen ? 'var(--surface-subtle)' : 'transparent',
                color: 'var(--ink)',
              }}
            >
              <List className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen((v) => !v);
                setTocOpen(false);
                setVocabOpen(false);
              }}
              aria-label="Reading appearance"
              title="Appearance"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
              style={{
                backgroundColor: settingsOpen ? 'var(--surface-subtle)' : 'transparent',
                color: 'var(--ink)',
              }}
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => {
                setVocabOpen(true);
                setTocOpen(false);
                setSettingsOpen(false);
                void loadBookVocab();
              }}
              aria-label="Book vocabulary"
              title="Saved vocabulary"
              className="relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
              style={{
                backgroundColor: vocabOpen ? 'var(--surface-subtle)' : 'transparent',
                color: 'var(--ink)',
              }}
            >
              <Bookmark className="h-4 w-4" strokeWidth={1.75} />
              {bookVocab.length > 0 && (
                <span
                  className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-medium text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {bookVocab.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Hairline overall progress bar */}
        <div className="h-[2px] w-full" style={{ backgroundColor: 'var(--border)' }}>
          <div
            className="h-full transition-all duration-150"
            style={{
              width: `${Math.round(overallProgress * 100)}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>
      </header>

      {/* Appearance settings popover */}
      {settingsOpen && (
        <div
          className="fixed right-3 top-16 z-40 w-72 rounded-2xl border p-4 sm:right-6"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
              Reading Appearance
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="rounded-full p-1 cursor-pointer"
              style={{ color: 'var(--muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Theme */}
          <div className="mt-4">
            <p className="mb-2 text-xs" style={{ color: 'var(--muted)' }}>
              Theme
            </p>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'light', label: 'Light', bg: '#FAF9F6', ink: '#1C1917' },
                { id: 'sepia', label: 'Sepia', bg: '#F4ECD8', ink: '#3B2F23' },
                { id: 'dark', label: 'Dark', bg: '#141413', ink: '#E6E2DA' },
              ] as Array<{ id: ReaderTheme; label: string; bg: string; ink: string }>).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updatePrefs({ theme: t.id })}
                  className="rounded-xl border py-2 text-xs font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: t.bg,
                    color: t.ink,
                    borderColor: prefs.theme === t.id ? 'var(--accent)' : 'var(--border)',
                    boxShadow:
                      prefs.theme === t.id ? '0 0 0 1px var(--accent)' : 'none',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font family */}
          <div className="mt-4">
            <p className="mb-2 text-xs" style={{ color: 'var(--muted)' }}>
              Typeface
            </p>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'serif', label: 'Newsreader' },
                { id: 'georgia', label: 'Georgia' },
                { id: 'sans', label: 'Sans' },
              ] as Array<{ id: ReaderFontFamily; label: string }>).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updatePrefs({ font_family: f.id })}
                  className="rounded-xl border py-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    fontFamily: getFontFamilyCss(f.id),
                    borderColor: prefs.font_family === f.id ? 'var(--accent)' : 'var(--border)',
                    backgroundColor:
                      prefs.font_family === f.id ? 'var(--accent-soft)' : 'transparent',
                    color: prefs.font_family === f.id ? 'var(--accent)' : 'var(--ink)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font size */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
              <span>Font size</span>
              <span>{prefs.font_size}px</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updatePrefs({ font_size: Math.max(14, prefs.font_size - 1) })}
                className="flex h-8 w-9 items-center justify-center rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={14}
                max={28}
                step={1}
                value={prefs.font_size}
                onChange={(e) => updatePrefs({ font_size: Number(e.target.value) })}
                className="flex-1 accent-[#B85D3B]"
              />
              <button
                type="button"
                onClick={() => updatePrefs({ font_size: Math.min(28, prefs.font_size + 1) })}
                className="flex h-8 w-9 items-center justify-center rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Column width */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
              <span>Column width</span>
              <span>{prefs.column_width}px</span>
            </div>
            <input
              type="range"
              min={520}
              max={920}
              step={20}
              value={prefs.column_width}
              onChange={(e) => updatePrefs({ column_width: Number(e.target.value) })}
              className="w-full accent-[#B85D3B]"
            />
          </div>
        </div>
      )}

      {/* Main reading canvas */}
      <main className="flex-1 px-5 pb-20 pt-10 sm:px-10 sm:pt-14">
        <div
          className="mx-auto transition-[max-width] duration-150"
          style={{ maxWidth: `${prefs.column_width}px` }}
        >
          <p className="mb-8 text-center text-xs" style={{ color: 'var(--muted)' }}>
            Click any word or select a phrase to translate
          </p>

          {chapterLoading ? (
            <div className="flex items-center justify-center py-24">
              <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--muted)' }} />
            </div>
          ) : (
            <article
              ref={articleRef}
              onClick={handleArticleClick}
              onMouseUp={handleArticleMouseUp}
              className="epub-prose"
              style={{
                fontFamily: getFontFamilyCss(prefs.font_family),
                fontSize: `${prefs.font_size}px`,
                lineHeight: prefs.line_height,
              }}
              dangerouslySetInnerHTML={{ __html: chapter?.html ?? '' }}
            />
          )}

          {/* Chapter navigation footer */}
          {chapter && (
            <nav
              className="mt-16 flex items-center justify-between gap-4 border-t pt-8"
              style={{ borderColor: 'var(--border)' }}
            >
              <button
                type="button"
                disabled={chapter.index <= 0}
                onClick={() => void openChapter(chapter.index - 1, 0)}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-35 cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>

              <span className="text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                {chapter.index + 1} / {totalChapters} · {Math.round(overallProgress * 100)}%
              </span>

              <button
                type="button"
                disabled={chapter.index >= totalChapters - 1}
                onClick={() => void openChapter(chapter.index + 1, 0)}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-35 cursor-pointer"
                style={{ borderColor: 'var(--border)' }}
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </nav>
          )}
        </div>
      </main>

      {/* TOC Drawer */}
      {tocOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}
            onClick={() => setTocOpen(false)}
          />
          <aside
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
                  Contents
                </p>
                <p className="mt-0.5 font-editorial text-base font-medium line-clamp-1">
                  {book.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                className="rounded-full p-1.5 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {tocItems.map((item) => {
                const active = chapter?.index === item.chapterIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTocOpen(false);
                      void openChapter(item.chapterIndex, 0);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors cursor-pointer"
                    style={{
                      paddingLeft: `${12 + item.level * 14}px`,
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--ink)',
                      fontWeight: active ? 500 : 400,
                    }}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* Book Vocabulary Drawer */}
      {vocabOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(0,0,0,0.3)' }}
            onClick={() => setVocabOpen(false)}
          />
          <aside
            className="relative z-10 flex h-full w-96 max-w-[90vw] flex-col border-l"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
                  Saved Words ({bookVocab.length})
                </p>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
                  From this book
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVocabOpen(false)}
                className="rounded-full p-1.5 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {bookVocab.length === 0 ? (
                <p className="py-10 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  No saved words yet. Click any word while reading to save it here.
                </p>
              ) : (
                bookVocab.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border p-3.5"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-editorial text-base font-medium">{entry.term}</p>
                        <p className="text-sm font-medium" style={{ color: 'var(--accent)' }}>
                          {entry.translation_pt}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakEnglish(entry.term)}
                        className="rounded-full p-1.5 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--ink)',
                        }}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {entry.context_sentence && (
                      <p
                        className="mt-2 font-editorial text-xs italic leading-relaxed"
                        style={{ color: 'var(--muted)' }}
                      >
                        “{entry.context_sentence}”
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="border-t p-4" style={{ borderColor: 'var(--border)' }}>
              <Link
                href="/vocabulary"
                className="flex w-full items-center justify-center rounded-full py-2.5 text-sm font-medium text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                Open full vocabulary notebook
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/* Lookup Popover */}
      {lookup && chapter && (
        <LookupPopover
          key={`${chapter.index}:${lookup.text}`}
          lookup={lookup}
          bookId={book.id}
          bookTitle={book.title}
          chapterIndex={chapter.index}
          chapterTitle={chapter.title}
          alreadySaved={savedSet.has(lookup.text.toLowerCase())}
          onClose={() => setLookup(null)}
          onSaved={() => {
            void loadBookVocab();
          }}
        />
      )}
    </div>
  );
}
