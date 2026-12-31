'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minimize2,
  Star,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { EpubReaderEngine } from '@/lib/epub';
import {
  extractLookupFromMouseUp,
  stopSpeech,
  type SelectedLookup,
} from '@/lib/selection';
import { normalizeBookLanguage } from '@/lib/srs';
import {
  DEFAULT_PREFERENCES,
  applyThemeAttribute,
  fetchRemotePreferences,
  loadLocalPreferences,
  saveRemotePreferences,
} from '@/lib/preferences';
import { usePageAudio } from '@/hooks/usePageAudio';
import { useBookSearch } from '@/hooks/useBookSearch';
import { useReadingActivity } from '@/hooks/useReadingActivity';
import { LookupPopover } from '@/components/LookupPopover';
import { BookReviewModal } from '@/components/BookReviewModal';
import { ReaderToolbar } from '@/components/reader/ReaderToolbar';
import { ReaderFooter } from '@/components/reader/ReaderFooter';
import { ReaderTtsBar } from '@/components/reader/ReaderTtsBar';
import { ReaderDrawers } from '@/components/reader/ReaderDrawers';
import type {
  BookLanguage,
  BookRecord,
  LoadedChapter,
  ReaderFontFamily,
  ReaderPreferences,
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
    .map((term) => `\\b${escapeRegExp(term).replace(/\s+/g, '\\s+')}\\b`)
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const pendingRatioRef = useRef<number | null>(null);
  const pendingJumpEndRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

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
  const [bookLang, setBookLang] = useState<BookLanguage>('en');

  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [vocabScope, setVocabScope] = useState<'all' | 'chapter'>('all');
  const [focusMode, setFocusMode] = useState(false);

  const [lookup, setLookup] = useState<SelectedLookup | null>(null);
  const [bookVocab, setBookVocab] = useState<VocabEntry[]>([]);

  const [stageSize, setStageSize] = useState({ width: 1024, height: 600 });
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [disableSlideAnim, setDisableSlideAnim] = useState(true);
  const [pageTurn, setPageTurn] = useState<{ id: number; dir: 'next' | 'prev' } | null>(null);
  const turnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPageFlip = useCallback((dir: 'next' | 'prev') => {
    setPageTurn((prev) => ({ id: (prev?.id ?? 0) + 1, dir }));
    if (turnTimerRef.current) clearTimeout(turnTimerRef.current);
    turnTimerRef.current = setTimeout(() => {
      setPageTurn(null);
    }, 480);
  }, []);

  useEffect(() => {
    return () => {
      if (turnTimerRef.current) clearTimeout(turnTimerRef.current);
    };
  }, []);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [finishPromptDismissed, setFinishPromptDismissed] = useState(false);

  const audio = usePageAudio(bookLang, articleRef);
  const search = useBookSearch(engineRef, searchOpen);
  const activity = useReadingActivity(bookId, user?.id);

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

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, focusMode]);

  const isTwoPage = prefs.reading_mode === 'book' && stageSize.width >= 900;

  const layout = useMemo(() => {
    const horizPad = isTwoPage ? 84 : stageSize.width < 640 ? 28 : 64;
    const vertPad = isTwoPage ? 44 : stageSize.width < 640 ? 20 : 28;
    const gap = isTwoPage ? 72 : 48;

    const maxInnerW = isTwoPage
      ? Math.min(1120, Math.max(680, stageSize.width - horizPad - 48))
      : Math.min(prefs.column_width, Math.max(240, stageSize.width - horizPad));

    const innerWidth = Math.max(220, Math.floor(maxInnerW));
    const innerHeight = Math.max(
      200,
      Math.floor(stageSize.height - vertPad - (isTwoPage ? 20 : 0))
    );
    const colWidth = isTwoPage
      ? Math.max(200, Math.floor((innerWidth - gap) / 2))
      : innerWidth;
    const stepPx = isTwoPage ? colWidth * 2 + gap * 2 : colWidth + gap;

    return { innerWidth, innerHeight, colWidth, gap, stepPx };
  }, [isTwoPage, prefs.column_width, stageSize.width, stageSize.height]);

  const totalSpreads = isTwoPage
    ? Math.max(1, Math.ceil(totalPages / 2))
    : Math.max(1, totalPages);

  const currentPageStart = isTwoPage ? spreadIndex * 2 + 1 : spreadIndex + 1;
  const currentPageEnd = isTwoPage
    ? Math.min(totalPages, spreadIndex * 2 + 2)
    : currentPageStart;
  const chapterRatio = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;

  const updatePrefs = useCallback(
    (patch: Partial<ReaderPreferences>) => {
      pendingRatioRef.current = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;
      setDisableSlideAnim(true);
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        applyThemeAttribute(next.theme);
        void saveRemotePreferences(next, user?.id);
        return next;
      });
    },
    [spreadIndex, totalSpreads, user?.id]
  );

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
        // Keep local override active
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

  const { stopPageAudio } = audio;
  const {
    resetSessionTick,
    persistProgress,
    flushReadingActivity,
    recordPageTurn,
    recordChapterVisit,
    scheduleProgressSave,
  } = activity;

  const openChapter = useCallback(
    async (index: number, targetRatio = 0, goToLastPage = false) => {
      const engine = engineRef.current;
      if (!engine) return;

      stopPageAudio();
      setChapterLoading(true);
      setLookup(null);
      setDisableSlideAnim(true);
      pendingJumpEndRef.current = goToLastPage;
      pendingRatioRef.current = goToLastPage ? 1 : targetRatio;
      try {
        const loaded = await engine.loadChapter(index);
        setChapter(loaded);
        setSpreadIndex(0);
        recordChapterVisit(index);
      } finally {
        setChapterLoading(false);
      }
    },
    [stopPageAudio, recordChapterVisit]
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
        resetSessionTick();

        if ((record.reading_status ?? 'want_to_read') === 'want_to_read') {
          setBook((prev) => (prev ? { ...prev, reading_status: 'reading' } : prev));
          void supabase
            .from('books')
            .update({ reading_status: 'reading', updated_at: new Date().toISOString() })
            .eq('id', bookId)
            .eq('user_id', user.id);
        }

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
        const startRatio = hasRequested ? 0 : record.scroll_progress ?? 0;

        await openChapter(startChapter, startRatio, false);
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
      stopSpeech();
      void flushReadingActivity();
      engineRef.current?.revokeAssetUrls();
      engineRef.current = null;
    };
  }, [
    bookId,
    user,
    requestedChapterParam,
    openChapter,
    loadBookVocab,
    resetSessionTick,
    flushReadingActivity,
  ]);

  const savedTermsKey = useMemo(
    () => bookVocab.map((v) => v.normalized_term).sort().join('|'),
    [bookVocab]
  );

  const decoratedChapterHtml = useMemo(() => {
    if (!chapter?.html) return '';
    const terms = savedTermsKey ? savedTermsKey.split('|') : [];
    return highlightSavedTermsInHtml(chapter.html, terms);
  }, [chapter, savedTermsKey]);

  useEffect(() => {
    if (!chapter || chapterLoading) return;
    const article = articleRef.current;
    if (!article) return;

    const raf = requestAnimationFrame(() => {
      const singleStep = layout.colWidth + layout.gap;
      const computedPages = Math.max(
        1,
        Math.round((article.scrollWidth + layout.gap) / singleStep)
      );
      const spreads = isTwoPage ? Math.max(1, Math.ceil(computedPages / 2)) : computedPages;
      setTotalPages(computedPages);

      setSpreadIndex((prev) => {
        if (pendingJumpEndRef.current) {
          pendingJumpEndRef.current = false;
          pendingRatioRef.current = null;
          return spreads - 1;
        }
        if (pendingRatioRef.current !== null) {
          const target = Math.round(pendingRatioRef.current * Math.max(0, spreads - 1));
          pendingRatioRef.current = null;
          return Math.max(0, Math.min(spreads - 1, target));
        }
        return Math.max(0, Math.min(spreads - 1, prev));
      });

      requestAnimationFrame(() => {
        setDisableSlideAnim(false);
      });
    });

    return () => cancelAnimationFrame(raf);
  }, [
    chapter,
    chapterLoading,
    decoratedChapterHtml,
    layout.colWidth,
    layout.gap,
    layout.innerHeight,
    prefs.font_size,
    prefs.line_height,
    prefs.font_family,
    isTwoPage,
  ]);

  useEffect(() => {
    if (!chapter || !engineRef.current || chapterLoading) return;
    const ratio = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;
    scheduleProgressSave(chapter.index, ratio, engineRef.current.chapterCount);
  }, [chapter, chapterLoading, spreadIndex, totalSpreads, scheduleProgressSave]);

  useEffect(() => {
    const flush = () => {
      if (!chapter || !engineRef.current) return;
      const ratio = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;
      void persistProgress(chapter.index, ratio, engineRef.current.chapterCount);
      void flushReadingActivity();
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
      else resetSessionTick();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
    };
  }, [
    chapter,
    spreadIndex,
    totalSpreads,
    persistProgress,
    flushReadingActivity,
    resetSessionTick,
  ]);

  const goNextPage = useCallback(() => {
    if (!chapter) return;
    stopPageAudio();
    setLookup(null);
    if (spreadIndex < totalSpreads - 1) {
      setDisableSlideAnim(false);
      setSpreadIndex((s) => s + 1);
      triggerPageFlip('next');
      recordPageTurn(isTwoPage ? 2 : 1);
    } else if (chapter.index < totalChapters - 1) {
      recordPageTurn(isTwoPage ? 2 : 1);
      void openChapter(chapter.index + 1, 0, false);
    }
  }, [
    chapter,
    spreadIndex,
    totalSpreads,
    totalChapters,
    openChapter,
    stopPageAudio,
    isTwoPage,
    recordPageTurn,
    triggerPageFlip,
  ]);

  const goPrevPage = useCallback(() => {
    if (!chapter) return;
    stopPageAudio();
    setLookup(null);
    if (spreadIndex > 0) {
      setDisableSlideAnim(false);
      setSpreadIndex((s) => s - 1);
      triggerPageFlip('prev');
    } else if (chapter.index > 0) {
      void openChapter(chapter.index - 1, 1, true);
    }
  }, [chapter, spreadIndex, openChapter, stopPageAudio, triggerPageFlip]);

  const goPrevChapter = useCallback(() => {
    if (chapter && chapter.index > 0) {
      void openChapter(chapter.index - 1, 0, false);
    }
  }, [chapter, openChapter]);

  const goNextChapter = useCallback(() => {
    if (chapter && chapter.index < totalChapters - 1) {
      void openChapter(chapter.index + 1, 0, false);
    }
  }, [chapter, totalChapters, openChapter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);

      if (e.key === 'Escape') {
        if (lookup || tocOpen || settingsOpen || vocabOpen || searchOpen) {
          setLookup(null);
          setTocOpen(false);
          setSettingsOpen(false);
          setVocabOpen(false);
          setSearchOpen(false);
        } else if (focusMode) {
          setFocusMode(false);
        }
        return;
      }

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        setTocOpen(false);
        setSettingsOpen(false);
        setVocabOpen(false);
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setTocOpen((v) => !v);
        setSettingsOpen(false);
        setVocabOpen(false);
        setSearchOpen(false);
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFocusMode((v) => !v);
        setSettingsOpen(false);
        setTocOpen(false);
        setVocabOpen(false);
        setSearchOpen(false);
        return;
      }

      if (lookup || tocOpen || settingsOpen || vocabOpen || searchOpen) return;

      if (e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevChapter();
      } else if (e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goNextChapter();
      } else if (e.key === '[') {
        e.preventDefault();
        goPrevChapter();
      } else if (e.key === ']') {
        e.preventDefault();
        goNextChapter();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevPage();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (e.shiftKey) goPrevPage();
        else goNextPage();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lookup,
    tocOpen,
    settingsOpen,
    vocabOpen,
    searchOpen,
    focusMode,
    goNextPage,
    goPrevPage,
    goNextChapter,
    goPrevChapter,
  ]);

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
          void openChapter(idx, 0, false);
        }
      }
    }
  };

  const handleArticleMouseUp = (e: React.MouseEvent<HTMLElement>) => {
    if (!articleRef.current) return;
    setSettingsOpen(false);
    const extracted = extractLookupFromMouseUp(e.nativeEvent, articleRef.current);
    setLookup(extracted ?? null);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [data-lookup-popover="true"]')) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    if (lookup || tocOpen || settingsOpen || vocabOpen || searchOpen) return;

    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt < 550 && Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.45) {
      if (dx < 0) goNextPage();
      else goPrevPage();
    }
  };

  const overallProgress = chapter
    ? Math.min(1, (chapter.index + chapterRatio) / Math.max(1, totalChapters))
    : book?.overall_progress ?? 0;

  const chapterVocab = useMemo(
    () => (chapter ? bookVocab.filter((v) => v.chapter_index === chapter.index) : []),
    [bookVocab, chapter]
  );

  const savedSet = new Set(bookVocab.map((v) => v.normalized_term));

  const canGoPrevPage = chapter ? spreadIndex > 0 || chapter.index > 0 : false;
  const canGoNextPage = chapter
    ? spreadIndex < totalSpreads - 1 || chapter.index < totalChapters - 1
    : false;
  const isAtEndOfBook =
    Boolean(chapter) &&
    !chapterLoading &&
    chapter!.index === totalChapters - 1 &&
    spreadIndex === totalSpreads - 1;

  if (loading) {
    return (
      <div className="flex h-[100svh] flex-col items-center justify-center gap-3 px-6 text-center">
        <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
        <p className="font-editorial text-xl">Opening your book…</p>
        <p className="text-xs" style={{ color: 'var(--muted)' }}>
          Paginating chapters safely in your browser.
        </p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="flex h-[100svh] flex-col items-center justify-center gap-5 px-6 text-center">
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
    <div className="flex h-[100svh] w-full flex-col overflow-hidden">
      <div
        className="h-[2px] w-full shrink-0"
        style={{ backgroundColor: 'color-mix(in srgb, var(--border) 70%, transparent)' }}
      >
        <div
          className="h-full transition-all duration-200"
          style={{
            width: `${Math.round(overallProgress * 100)}%`,
            backgroundColor: 'var(--accent)',
          }}
        />
      </div>

      {!focusMode && (
        <ReaderToolbar
          bookTitle={book.title}
          chapterTitle={chapter?.title ?? 'Chapter 1'}
          chapterIndex={chapter?.index ?? 0}
          totalChapters={totalChapters}
          readingMode={prefs.reading_mode}
          ttsOpen={audio.ttsOpen}
          searchOpen={searchOpen}
          tocOpen={tocOpen}
          settingsOpen={settingsOpen}
          vocabOpen={vocabOpen}
          vocabCount={bookVocab.length}
          onPrevChapter={goPrevChapter}
          onNextChapter={goNextChapter}
          onSetReadingMode={(reading_mode) => updatePrefs({ reading_mode })}
          onToggleAudio={() => {
            if (audio.ttsOpen && audio.ttsPlaying) {
              audio.stopPageAudio();
              audio.setTtsOpen(false);
            } else {
              audio.playVisiblePageAudio();
            }
          }}
          onOpenSearch={() => {
            setSearchOpen(true);
            setTocOpen(false);
            setSettingsOpen(false);
            setVocabOpen(false);
          }}
          onEnterFocus={() => {
            setFocusMode(true);
            setTocOpen(false);
            setSettingsOpen(false);
            setVocabOpen(false);
            setSearchOpen(false);
          }}
          onOpenToc={() => {
            setTocOpen(true);
            setSettingsOpen(false);
            setVocabOpen(false);
            setSearchOpen(false);
          }}
          onToggleSettings={() => {
            setSettingsOpen((v) => !v);
            setTocOpen(false);
            setVocabOpen(false);
            setSearchOpen(false);
          }}
          onOpenVocab={() => {
            setVocabScope('all');
            setVocabOpen(true);
            setTocOpen(false);
            setSettingsOpen(false);
            setSearchOpen(false);
            void loadBookVocab();
          }}
        />
      )}

      <main
        ref={stageRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-2 sm:px-6"
      >
        {canGoPrevPage && (
          <button
            type="button"
            onClick={goPrevPage}
            aria-label="Previous page"
            title="Previous page (←)"
            className="absolute left-2 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border opacity-35 transition-all hover:opacity-95 cursor-pointer sm:left-4 md:flex"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {canGoNextPage && (
          <button
            type="button"
            onClick={goNextPage}
            aria-label="Next page"
            title="Next page (→ or Space)"
            className="absolute right-2 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border opacity-35 transition-all hover:opacity-95 cursor-pointer sm:right-4 md:flex"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}

        {chapterLoading ? (
          <div className="flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--muted)' }} />
          </div>
        ) : (
          <div
            className={isTwoPage ? 'open-book-shell px-9 py-6' : 'relative'}
            style={
              isTwoPage
                ? {
                    width: `${layout.innerWidth + 72}px`,
                    height: `${layout.innerHeight + 48}px`,
                  }
                : undefined
            }
          >
            {isTwoPage && <div className="open-book-spine" aria-hidden="true" />}
            {isTwoPage && pageTurn && (
              <div className="open-book-turn-stage" aria-hidden="true">
                <div
                  key={`leaf-${pageTurn.id}`}
                  className={`open-book-leaf ${
                    pageTurn.dir === 'next' ? 'open-book-leaf-next' : 'open-book-leaf-prev'
                  }`}
                />
              </div>
            )}

            <div
              className={`relative overflow-hidden ${
                isTwoPage && pageTurn ? 'open-book-content-turn' : ''
              }`}
              style={{
                width: `${layout.innerWidth}px`,
                height: `${layout.innerHeight}px`,
              }}
            >
              <article
                ref={articleRef}
                onClick={handleArticleClick}
                onMouseUp={handleArticleMouseUp}
                className="epub-prose epub-paginated"
                style={{
                  width: `${layout.innerWidth}px`,
                  height: `${layout.innerHeight}px`,
                  columnWidth: `${layout.colWidth}px`,
                  columnGap: `${layout.gap}px`,
                  fontFamily: getFontFamilyCss(prefs.font_family),
                  fontSize: `${prefs.font_size}px`,
                  lineHeight: prefs.line_height,
                  transform: `translate3d(-${spreadIndex * layout.stepPx}px, 0, 0)`,
                  transition: disableSlideAnim
                    ? 'none'
                    : isTwoPage
                    ? 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                dangerouslySetInnerHTML={{ __html: decoratedChapterHtml }}
              />
            </div>
          </div>
        )}

        {audio.ttsOpen && (
          <ReaderTtsBar
            bookLang={bookLang}
            ttsPlaying={audio.ttsPlaying}
            ttsPaused={audio.ttsPaused}
            ttsRate={audio.ttsRate}
            ttsVoices={audio.ttsVoices}
            ttsVoiceUri={audio.ttsVoiceUri}
            voiceMenuOpen={audio.voiceMenuOpen}
            chunkProgress={audio.ttsChunkProgress}
            onTogglePlayPause={audio.handleTogglePlayPause}
            onStop={() => {
              audio.stopPageAudio();
              audio.setTtsOpen(false);
            }}
            onRateChange={audio.handleRateChange}
            onToggleVoiceMenu={() => audio.setVoiceMenuOpen((v) => !v)}
            onVoiceChange={audio.handleVoiceChange}
          />
        )}

        {focusMode && (
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            aria-label="Exit focus mode"
            className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium opacity-70 backdrop-blur-md transition-opacity hover:opacity-100 cursor-pointer"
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

        {isAtEndOfBook && !finishPromptDismissed && !audio.ttsOpen && !focusMode && (
          <div
            role="status"
            className="animate-popover-in absolute bottom-3 left-1/2 z-20 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border px-4 py-3 backdrop-blur-md"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 40%, var(--border-strong))',
              backgroundColor: 'color-mix(in srgb, var(--surface) 96%, transparent)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                You reached the final page
              </p>
              <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                Mark finished &amp; leave a quick rating?
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setReviewOpen(true)}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: '#FCFBF8' }}
              >
                <Star className="h-3 w-3" />
                <span>Rate</span>
              </button>
              <button
                type="button"
                onClick={() => setFinishPromptDismissed(true)}
                aria-label="Dismiss finish prompt"
                className="rounded-full p-1 hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </main>

      {!focusMode && chapter && (
        <ReaderFooter
          canGoPrevPage={canGoPrevPage}
          canGoNextPage={canGoNextPage}
          isTwoPage={isTwoPage}
          currentPageStart={currentPageStart}
          currentPageEnd={currentPageEnd}
          totalPages={totalPages}
          chapterIndex={chapter.index}
          totalChapters={totalChapters}
          chapterVocabCount={chapterVocab.length}
          syncStatus={activity.syncStatus}
          onPrevPage={goPrevPage}
          onNextPage={goNextPage}
          onReviewChapterVocab={() => {
            setVocabScope('chapter');
            setVocabOpen(true);
            setTocOpen(false);
            setSettingsOpen(false);
            setSearchOpen(false);
          }}
          onRetrySync={activity.retrySync}
        />
      )}

      <ReaderDrawers
        bookTitle={book.title}
        bookLang={bookLang}
        chapterIndex={chapter?.index ?? 0}
        tocItems={tocItems}
        prefs={prefs}
        searchOpen={searchOpen}
        settingsOpen={settingsOpen}
        tocOpen={tocOpen}
        vocabOpen={vocabOpen}
        searchInputRef={search.searchInputRef}
        searchQuery={search.searchQuery}
        searchResults={search.searchResults}
        searching={search.searching}
        vocabScope={vocabScope}
        bookVocab={bookVocab}
        chapterVocab={chapterVocab}
        onCloseSearch={() => setSearchOpen(false)}
        onCloseSettings={() => setSettingsOpen(false)}
        onCloseToc={() => setTocOpen(false)}
        onCloseVocab={() => setVocabOpen(false)}
        onSearchQueryChange={search.updateQuery}
        onOpenChapter={(idx, ratio = 0) => void openChapter(idx, ratio, false)}
        onUpdatePrefs={updatePrefs}
        onUpdateBookLanguage={(lang) => void updateBookLanguage(lang)}
        onSetVocabScope={setVocabScope}
      />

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

      {reviewOpen && (
        <BookReviewModal
          book={book}
          defaultStatus="finished"
          onClose={() => setReviewOpen(false)}
          onSaved={(updated) => {
            setBook(updated);
            setFinishPromptDismissed(true);
          }}
        />
      )}
    </div>
  );
}
