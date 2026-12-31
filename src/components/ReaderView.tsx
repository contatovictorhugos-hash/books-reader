'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { EpubReaderEngine } from '@/lib/epub';
import { extractLookupFromMouseUp, speakEnglish, type SelectedLookup } from '@/lib/selection';
import {
  getEnglishDisplayTerm,
  getPortugueseDisplayTerm,
  normalizeBookLanguage,
} from '@/lib/srs';
import {
  DEFAULT_PREFERENCES,
  applyThemeAttribute,
  fetchRemotePreferences,
  loadLocalPreferences,
  saveRemotePreferences,
} from '@/lib/preferences';
import { LookupPopover } from '@/components/LookupPopover';
import type {
  BookLanguage,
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

function estimateReadingMinutes(html: string): number {
  const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return 1;
  const words = plain.split(' ').length;
  return Math.max(1, Math.round(words / 220));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightSavedTermsInHtml(html: string, terms: string[]): string {
  if (!html || terms.length === 0 || typeof DOMParser === 'undefined') return html;

  const unique = Array.from(
    new Set(terms.map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 2))
  )
    .sort((a, b) => b.length - a.length)
    .slice(0, 150);

  if (unique.length === 0) return html;

  const pattern = unique
    .map((term) => {
      const escaped = escapeRegExp(term).replace(/\s+/g, '\\s+');
      return `\\b${escaped}\\b`;
    })
    .join('|');

  const regex = new RegExp(`(${pattern})`, 'gi');
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html');
  const skipTags = new Set(['A', 'CODE', 'PRE', 'SCRIPT', 'STYLE', 'SPAN']);

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const parent = current.parentElement;
    if (
      parent &&
      !skipTags.has(parent.tagName) &&
      !parent.classList.contains('saved-vocab-mark') &&
      current.nodeValue &&
      regex.test(current.nodeValue)
    ) {
      textNodes.push(current as Text);
    }
    regex.lastIndex = 0;
    current = walker.nextNode();
  }

  for (const node of textNodes) {
    const text = node.nodeValue ?? '';
    regex.lastIndex = 0;
    const parts = text.split(regex);
    if (parts.length <= 1) continue;

    const frag = doc.createDocumentFragment();
    parts.forEach((part, idx) => {
      if (!part) return;
      if (idx % 2 === 1) {
        const span = doc.createElement('span');
        span.className = 'saved-vocab-mark';
        span.textContent = part;
        frag.appendChild(span);
      } else {
        frag.appendChild(doc.createTextNode(part));
      }
    });
    node.parentNode?.replaceChild(frag, node);
  }

  return doc.body.innerHTML;
}

export function ReaderView({ bookId }: { bookId: string }) {
  const { user } = useUserSession();
  const searchParams = useSearchParams();
  const requestedChapterParam = searchParams.get('chapter');

  const engineRef = useRef<EpubReaderEngine | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoringScrollRef = useRef(false);
  const lastScrollYRef = useRef(0);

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
  const [vocabScope, setVocabScope] = useState<'all' | 'chapter'>('all');
  const [headerHidden, setHeaderHidden] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [bookLang, setBookLang] = useState<BookLanguage>('en');

  const [lookup, setLookup] = useState<SelectedLookup | null>(null);
  const [bookVocab, setBookVocab] = useState<VocabEntry[]>([]);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    applyThemeAttribute(prefs.theme);
  }, [prefs.theme]);

  useEffect(() => {
    let active = true;
    void fetchRemotePreferences(user?.id).then((remote) => {
      if (active) {
        setPrefs(remote);
        applyThemeAttribute(remote.theme);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const updatePrefs = useCallback((patch: Partial<ReaderPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      applyThemeAttribute(next.theme);
      void saveRemotePreferences(next, user?.id);
      return next;
    });
  }, [user?.id]);

  const updateBookLanguage = useCallback(
    async (nextLang: BookLanguage) => {
      setBookLang(nextLang);
      setBook((prev) => (prev ? { ...prev, language: nextLang } : prev));
      setLookup(null);
      if (!user) return;
      try {
        const supabase = getSupabaseClient();
        await supabase
          .from('books')
          .update({ language: nextLang, updated_at: new Date().toISOString() })
          .eq('id', bookId)
          .eq('user_id', user.id);
      } catch {
        // Keep local language override active
      }
    },
    [bookId, user]
  );

  const loadBookVocab = useCallback(async () => {
    if (!user) return;
    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from('vocab_entries')
      .select('*')
      .eq('book_id', bookId)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (data) setBookVocab(data as VocabEntry[]);
  }, [bookId, user]);

  const persistProgress = useCallback(
    async (chapterIndex: number, scrollProgress: number, chapterCount: number) => {
      if (chapterCount <= 0 || !user) return;
      const clampedScroll = Math.max(0, Math.min(1, scrollProgress));
      const overall = Math.min(1, (chapterIndex + clampedScroll) / chapterCount);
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
          .eq('id', bookId)
          .eq('user_id', user.id);
      } catch {
        // Ignore transient network errors
      }
    },
    [bookId, user]
  );

  const openChapter = useCallback(
    async (index: number, restoreScroll = 0) => {
      const engine = engineRef.current;
      if (!engine) return;

      setChapterLoading(true);
      setLookup(null);
      setHeaderHidden(false);
      try {
        const loaded = await engine.loadChapter(index);
        setChapter(loaded);
        restoringScrollRef.current = true;

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const maxScroll =
              document.documentElement.scrollHeight - window.innerHeight;
            const targetY = restoreScroll > 0 && maxScroll > 0 ? maxScroll * restoreScroll : 0;
            window.scrollTo({
              top: targetY,
              behavior: restoreScroll > 0.02 ? 'smooth' : ('instant' as ScrollBehavior),
            });
            lastScrollYRef.current = targetY;
            setScrollPct(restoreScroll);
            setTimeout(() => {
              restoringScrollRef.current = false;
            }, 350);
          });
        });

        void persistProgress(loaded.index, restoreScroll, engine.chapterCount);
      } finally {
        setChapterLoading(false);
      }
    },
    [persistProgress]
  );

  useEffect(() => {
    if (!user) return;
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
          .eq('user_id', user.id)
          .single();

        if (bookErr || !bookData) {
          throw new Error('Book not found in your library.');
        }

        const record = bookData as BookRecord;
        if (!active) return;
        setBook(record);
        setBookLang(normalizeBookLanguage(record.language));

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
  }, [bookId, user, requestedChapterParam, openChapter, loadBookVocab]);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollYRef.current;

      if (!settingsOpen && !tocOpen && !vocabOpen && !lookup) {
        if (currentY < 100) {
          setHeaderHidden(false);
        } else if (delta > 10 && currentY > 140) {
          setHeaderHidden(true);
        } else if (delta < -8) {
          setHeaderHidden(false);
        }
      }
      lastScrollYRef.current = currentY;

      if (restoringScrollRef.current || !chapter || !engineRef.current) return;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, currentY / maxScroll)) : 1;
      setScrollPct(ratio);

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const currentChapterIdx = chapter.index;
      const count = engineRef.current.chapterCount;
      saveTimerRef.current = setTimeout(() => {
        void persistProgress(currentChapterIdx, ratio, count);
      }, 1200);
    };

    const flushProgress = () => {
      if (chapter && engineRef.current) {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 1;
        void persistProgress(chapter.index, ratio, engineRef.current.chapterCount);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushProgress();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', flushProgress);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', flushProgress);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [chapter, persistProgress, settingsOpen, tocOpen, vocabOpen, lookup]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (lookup || tocOpen || settingsOpen || vocabOpen) {
          setLookup(null);
          setTocOpen(false);
          setSettingsOpen(false);
          setVocabOpen(false);
        } else if (focusMode) {
          setFocusMode(false);
        }
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setTocOpen((v) => !v);
        setSettingsOpen(false);
        setVocabOpen(false);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFocusMode((v) => !v);
        setSettingsOpen(false);
        setTocOpen(false);
        setVocabOpen(false);
      } else if (
        e.key === 'ArrowLeft' &&
        chapter &&
        chapter.index > 0 &&
        !lookup &&
        !tocOpen &&
        !settingsOpen &&
        !vocabOpen
      ) {
        void openChapter(chapter.index - 1, 0);
      } else if (
        e.key === 'ArrowRight' &&
        chapter &&
        engineRef.current &&
        chapter.index < engineRef.current.chapterCount - 1 &&
        !lookup &&
        !tocOpen &&
        !settingsOpen &&
        !vocabOpen
      ) {
        void openChapter(chapter.index + 1, 0);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chapter, lookup, tocOpen, settingsOpen, vocabOpen, focusMode, openChapter]);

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

  const readingMinutes = useMemo(
    () => (chapter ? estimateReadingMinutes(chapter.html) : 1),
    [chapter]
  );

  const savedTermsKey = useMemo(
    () => bookVocab.map((v) => v.normalized_term).sort().join('|'),
    [bookVocab]
  );

  const decoratedChapterHtml = useMemo(() => {
    if (!chapter?.html) return '';
    const terms = savedTermsKey ? savedTermsKey.split('|') : [];
    return highlightSavedTermsInHtml(chapter.html, terms);
  }, [chapter, savedTermsKey]);

  const chapterVocab = useMemo(
    () => (chapter ? bookVocab.filter((v) => v.chapter_index === chapter.index) : []),
    [bookVocab, chapter]
  );

  const visibleDrawerVocab = vocabScope === 'chapter' ? chapterVocab : bookVocab;
  const savedSet = new Set(bookVocab.map((v) => v.normalized_term));

  if (loading) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center gap-3 px-6 text-center">
        <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
        <p className="font-editorial text-xl">Opening your book…</p>
        <p className="text-xs" style={{ color: 'var(--muted)' }}>
          Sanitizing chapters safely in your browser.
        </p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-editorial text-3xl">{error ?? 'Book not found'}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium"
          style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to library
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100svh] flex-col">
      {/* Whisper-thin fixed progress bar */}
      <div
        className="fixed left-0 right-0 top-0 z-50 h-[2px]"
        style={{ backgroundColor: 'color-mix(in srgb, var(--border) 60%, transparent)' }}
      >
        <div
          className="h-full transition-all duration-150"
          style={{
            width: `${Math.round(overallProgress * 100)}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      {/* Auto-hiding translucent header (hidden completely in Focus Mode) */}
      <header
        className={`fixed left-0 right-0 top-0 z-30 border-b backdrop-blur-xl transition-all duration-300 ${
          headerHidden || focusMode
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
        style={{
          borderColor: 'color-mix(in srgb, var(--border) 75%, transparent)',
          backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              href="/"
              aria-label="Back to library"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:opacity-75"
              style={{ color: 'var(--muted)' }}
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            </Link>
            <div className="min-w-0 pl-0.5">
              <p className="truncate font-editorial text-[15px] font-medium leading-tight">
                {book.title}
              </p>
              <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                {chapter?.title ?? 'Chapter 1'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setFocusMode((v) => !v);
                setTocOpen(false);
                setSettingsOpen(false);
                setVocabOpen(false);
              }}
              aria-label="Toggle focus mode"
              title="Focus mode (F)"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
              style={{
                backgroundColor: focusMode ? 'var(--surface-subtle)' : 'transparent',
                color: 'var(--ink)',
              }}
            >
              <Maximize2 className="h-4 w-4" strokeWidth={1.7} />
            </button>

            <button
              type="button"
              onClick={() => {
                setTocOpen(true);
                setSettingsOpen(false);
                setVocabOpen(false);
              }}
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
              onClick={() => {
                setSettingsOpen((v) => !v);
                setTocOpen(false);
                setVocabOpen(false);
              }}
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
              onClick={() => {
                setVocabScope('all');
                setVocabOpen(true);
                setTocOpen(false);
                setSettingsOpen(false);
                void loadBookVocab();
              }}
              aria-label="Open book vocabulary"
              title="Saved vocabulary"
              className="relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer"
              style={{
                backgroundColor: vocabOpen ? 'var(--surface-subtle)' : 'transparent',
                color: 'var(--ink)',
              }}
            >
              <Bookmark className="h-4 w-4" strokeWidth={1.7} />
              {bookVocab.length > 0 && (
                <span
                  className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {bookVocab.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Subtle floating Focus Mode exit control */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          aria-label="Exit focus mode"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-md transition-opacity hover:opacity-100 opacity-75 cursor-pointer"
          style={{
            borderColor: 'var(--border-strong)',
            backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
            color: 'var(--ink)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <Minimize2 className="h-3.5 w-3.5" />
          <span>Exit focus</span>
          <span className="keycap">F</span>
        </button>
      )}

      {/* Main reading canvas */}
      <main
        className={`flex-1 px-6 sm:px-12 transition-[padding] duration-300 ${
          focusMode ? 'pb-16 pt-16 sm:pt-20' : 'pb-24 pt-24 sm:pt-28'
        }`}
      >
        <div
          className="mx-auto transition-[max-width] duration-200"
          style={{ maxWidth: `${prefs.column_width}px` }}
        >
          {chapter && !focusMode && (
            <div
              className="mb-10 flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-[11px]"
              style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
            >
              <span className="uppercase tracking-[0.18em]">
                Chapter {chapter.index + 1} of {totalChapters} · {bookLang.toUpperCase()}
              </span>
              <span className="font-editorial italic text-xs">
                ~{readingMinutes} min read · Tap a word or select a phrase
              </span>
            </div>
          )}

          {chapterLoading ? (
            <div className="flex items-center justify-center py-28">
              <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--muted)' }} />
            </div>
          ) : (
            <article
              ref={articleRef}
              onClick={handleArticleClick}
              onMouseUp={handleArticleMouseUp}
              className="epub-prose animate-fade-up"
              style={{
                fontFamily: getFontFamilyCss(prefs.font_family),
                fontSize: `${prefs.font_size}px`,
                lineHeight: prefs.line_height,
              }}
              dangerouslySetInnerHTML={{ __html: decoratedChapterHtml }}
            />
          )}

          {/* End-of-chapter review shortcut when words were saved here */}
          {chapter && !focusMode && chapterVocab.length > 0 && (
            <div
              className="editorial-card mt-16 flex flex-col items-start justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <div>
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: 'var(--accent)' }}
                >
                  Chapter Reinforcement
                </p>
                <p className="mt-1 font-editorial text-lg font-medium">
                  {chapterVocab.length}{' '}
                  {chapterVocab.length === 1 ? 'word saved' : 'words saved'} in this chapter
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVocabScope('chapter');
                  setVocabOpen(true);
                  setTocOpen(false);
                  setSettingsOpen(false);
                }}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Review chapter words</span>
              </button>
            </div>
          )}

          {chapter && !focusMode && (
            <nav
              className="mt-12 flex items-center justify-between gap-4 border-t pt-8"
              style={{ borderColor: 'var(--border)' }}
            >
              <button
                type="button"
                disabled={chapter.index <= 0}
                onClick={() => void openChapter(chapter.index - 1, 0)}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium transition-all hover:opacity-80 disabled:opacity-30 cursor-pointer"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>

              <span className="font-editorial text-sm italic tabular-nums" style={{ color: 'var(--muted)' }}>
                {Math.round(overallProgress * 100)}% complete
              </span>

              <button
                type="button"
                disabled={chapter.index >= totalChapters - 1}
                onClick={() => void openChapter(chapter.index + 1, 0)}
                className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium transition-all hover:opacity-80 disabled:opacity-30 cursor-pointer"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--surface)',
                }}
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </nav>
          )}
        </div>
      </main>

      {/* Reading Studio Side Drawer (non-overlapping on desktop) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.25)' }}
            onClick={() => setSettingsOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Reading studio"
            className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l p-5"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="flex items-center justify-between border-b pb-4"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: 'var(--accent)' }}
                >
                  Reading Studio
                </p>
                <p className="mt-0.5 font-editorial text-lg font-medium">
                  Appearance
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close reading studio"
                className="rounded-full p-1.5 hover:opacity-70 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pt-5 space-y-6">
              {/* Book Language Override (EN->PT / PT->EN) */}
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Book Language &amp; Lookup Direction
                </p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {([
                    { id: 'en', label: 'EN → PT-BR' },
                    { id: 'pt', label: 'PT-BR → EN' },
                  ] as Array<{ id: BookLanguage; label: string }>).map((opt) => {
                    const active = bookLang === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void updateBookLanguage(opt.id)}
                        className="rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--surface)' : 'transparent',
                          color: active ? 'var(--accent)' : 'var(--muted)',
                          boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme cards */}
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Paper
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { id: 'light', label: 'Paper', bg: '#F6F3EC', ink: '#191714' },
                    { id: 'sepia', label: 'Sepia', bg: '#EFE6D2', ink: '#33271C' },
                    { id: 'dark', label: 'Night', bg: '#161513', ink: '#EAE5DC' },
                  ] as Array<{ id: ReaderTheme; label: string; bg: string; ink: string }>).map((t) => {
                    const active = prefs.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updatePrefs({ theme: t.id })}
                        aria-label={`Switch to ${t.label} theme`}
                        className="flex flex-col items-center justify-center rounded-xl border py-2.5 transition-all cursor-pointer"
                        style={{
                          backgroundColor: t.bg,
                          color: t.ink,
                          borderColor: active ? 'var(--accent)' : 'var(--border-strong)',
                          boxShadow: active ? '0 0 0 1px var(--accent)' : 'none',
                        }}
                      >
                        <span className="font-editorial text-lg leading-none">Aa</span>
                        <span className="mt-1 text-[10px] font-medium opacity-75">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Typeface */}
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Typeface
                </p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {([
                    { id: 'serif', label: 'Editorial' },
                    { id: 'georgia', label: 'Classic' },
                    { id: 'sans', label: 'Sans' },
                  ] as Array<{ id: ReaderFontFamily; label: string }>).map((f) => {
                    const active = prefs.font_family === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updatePrefs({ font_family: f.id })}
                        className="rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer"
                        style={{
                          fontFamily: getFontFamilyCss(f.id),
                          backgroundColor: active ? 'var(--surface)' : 'transparent',
                          color: active ? 'var(--ink)' : 'var(--muted)',
                          boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font size */}
              <div>
                <div
                  className="mb-2.5 flex items-center justify-between text-xs"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <span className="font-medium">Size</span>
                  <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                    {prefs.font_size}px
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Decrease font size"
                    onClick={() => updatePrefs({ font_size: Math.max(14, prefs.font_size - 1) })}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-75"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg)' }}
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <input
                    type="range"
                    aria-label="Font size"
                    min={14}
                    max={28}
                    step={1}
                    value={prefs.font_size}
                    onChange={(e) => updatePrefs({ font_size: Number(e.target.value) })}
                    className="editorial-range flex-1"
                  />
                  <button
                    type="button"
                    aria-label="Increase font size"
                    onClick={() => updatePrefs({ font_size: Math.min(28, prefs.font_size + 1) })}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-75"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg)' }}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* Line spacing */}
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Line spacing
                </p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {[
                    { label: 'Compact', val: 1.55 },
                    { label: 'Balanced', val: 1.75 },
                    { label: 'Airy', val: 1.95 },
                  ].map((opt) => {
                    const active = Math.abs(prefs.line_height - opt.val) < 0.08;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => updatePrefs({ line_height: opt.val })}
                        className="rounded-lg py-1.5 text-[11px] font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--surface)' : 'transparent',
                          color: active ? 'var(--ink)' : 'var(--muted)',
                          boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Measure */}
              <div>
                <div
                  className="mb-2.5 flex items-center justify-between text-xs"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <span className="font-medium">Measure</span>
                  <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                    {prefs.column_width}px
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Column width"
                  min={520}
                  max={920}
                  step={20}
                  value={prefs.column_width}
                  onChange={(e) => updatePrefs({ column_width: Number(e.target.value) })}
                  className="editorial-range"
                />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TOC Drawer (wraps long chapter titles up to 2 lines) */}
      {tocOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 backdrop-blur-[2px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.35)' }}
            onClick={() => setTocOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Table of contents"
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-5"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="min-w-0">
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: 'var(--accent)' }}
                >
                  Contents
                </p>
                <p className="mt-1 line-clamp-2 font-editorial text-lg font-medium leading-snug">
                  {book.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close table of contents"
                onClick={() => setTocOpen(false)}
                className="shrink-0 rounded-full p-1.5 cursor-pointer hover:opacity-75"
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
                    className="flex w-full items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer"
                    style={{
                      paddingLeft: `${14 + item.level * 14}px`,
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--ink-soft)',
                      fontWeight: active ? 500 : 400,
                    }}
                  >
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'transparent',
                      }}
                    />
                    <span className="line-clamp-2 leading-snug">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}

      {/* Book Vocabulary Drawer (with chapter filter & non-italic translations) */}
      {vocabOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[2px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.35)' }}
            onClick={() => setVocabOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Book vocabulary"
            className="relative z-10 flex h-full w-96 max-w-[90vw] flex-col border-l"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="border-b px-5 py-5"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p
                    className="text-[10px] font-semibold uppercase tracking-[0.2em]"
                    style={{ color: 'var(--accent)' }}
                  >
                    Saved Words ({bookVocab.length})
                  </p>
                  <p className="mt-1 font-editorial text-lg font-medium">
                    From this book
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close book vocabulary"
                  onClick={() => setVocabOpen(false)}
                  className="rounded-full p-1.5 cursor-pointer hover:opacity-75"
                  style={{ color: 'var(--muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className="mt-4 inline-flex rounded-full border p-0.5"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
              >
                <button
                  type="button"
                  onClick={() => setVocabScope('all')}
                  className="rounded-full px-3 py-1 text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: vocabScope === 'all' ? 'var(--surface)' : 'transparent',
                    color: vocabScope === 'all' ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  All book ({bookVocab.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVocabScope('chapter')}
                  className="rounded-full px-3 py-1 text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor:
                      vocabScope === 'chapter' ? 'var(--surface)' : 'transparent',
                    color: vocabScope === 'chapter' ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  This chapter ({chapterVocab.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {visibleDrawerVocab.length === 0 ? (
                <p
                  className="py-12 text-center text-sm not-italic"
                  style={{ color: 'var(--muted)' }}
                >
                  {vocabScope === 'chapter'
                    ? 'No words saved in this chapter yet.'
                    : 'Tap any word or select a phrase while reading to build your notebook.'}
                </p>
              ) : (
                visibleDrawerVocab.map((entry) => {
                  const englishTerm = getEnglishDisplayTerm(entry);
                  const ptTerm = getPortugueseDisplayTerm(entry);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border p-4"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--bg)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="mb-1 flex items-center gap-1.5">
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em]"
                              style={{
                                backgroundColor: 'var(--surface-subtle)',
                                color: 'var(--ink-soft)',
                              }}
                            >
                              {entry.direction === 'pt-en' ? 'PT→EN' : 'EN→PT'}
                            </span>
                          </div>
                          <p className="font-editorial text-lg font-medium leading-tight">
                            {englishTerm}
                          </p>
                          <p
                            className="mt-0.5 text-sm font-medium not-italic"
                            style={{ color: 'var(--accent)' }}
                          >
                            {ptTerm}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Pronounce ${englishTerm} in English`}
                          onClick={() => speakEnglish(englishTerm)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: 'var(--surface)',
                            color: 'var(--ink)',
                          }}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {entry.definition_en && (
                        <p
                          className="mt-1.5 text-xs not-italic leading-relaxed"
                          style={{ color: 'var(--ink-soft)' }}
                        >
                          {entry.definition_en}
                        </p>
                      )}
                      {entry.context_sentence && (
                        <p
                          className="mt-2.5 border-l-2 pl-2.5 text-xs not-italic leading-relaxed"
                          style={{ borderColor: 'var(--border-strong)', color: 'var(--muted)' }}
                        >
                          “{entry.context_sentence}”
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <div className="border-t p-4" style={{ borderColor: 'var(--border)' }}>
              <Link
                href="/vocabulary"
                className="flex w-full items-center justify-center rounded-full py-2.5 text-[13px] font-medium transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                Open full vocabulary notebook
              </Link>
            </div>
          </aside>
        </div>
      )}

      {lookup && chapter && (
        <LookupPopover
          key={`${chapter.index}:${bookLang}:${lookup.text}`}
          lookup={lookup}
          bookId={book.id}
          bookTitle={book.title}
          bookLanguage={bookLang}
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
