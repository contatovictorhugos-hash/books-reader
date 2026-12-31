'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Headphones,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { EpubReaderEngine } from '@/lib/epub';
import {
  extractLookupFromMouseUp,
  extractVisiblePageText,
  formatVoiceLabel,
  getRankedVoices,
  getSavedVoiceUri,
  pauseSpeech,
  saveVoiceUri,
  speakEnglish,
  splitIntoSpeechChunks,
  startSpeechChunkSession,
  stopSpeech,
  type SelectedLookup,
} from '@/lib/selection';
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
import { BookReviewModal } from '@/components/BookReviewModal';
import type {
  BookLanguage,
  BookRecord,
  BookSearchResult,
  LoadedChapter,
  ReaderFontFamily,
  ReaderPreferences,
  ReaderTheme,
  ReadingMode,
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

function renderSnippetHighlight(snippet: string, matchText: string) {
  if (!matchText) return snippet;
  const regex = new RegExp(`(${escapeRegExp(matchText)})`, 'gi');
  const parts = snippet.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === matchText.toLowerCase() ? (
      <mark
        key={idx}
        className="rounded px-0.5 font-medium"
        style={{ backgroundColor: 'var(--highlight)', color: 'var(--ink)' }}
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function ReaderView({ bookId }: { bookId: string }) {
  const { user } = useUserSession();
  const searchParams = useSearchParams();
  const requestedChapterParam = searchParams.get('chapter');

  const engineRef = useRef<EpubReaderEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRatioRef = useRef<number | null>(null);
  const pendingJumpEndRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Real CSS multi-column pagination state
  const [stageSize, setStageSize] = useState({ width: 1024, height: 600 });
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [disableSlideAnim, setDisableSlideAnim] = useState(true);

  // Continuous page TTS state
  const [ttsOpen, setTtsOpen] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [ttsPaused, setTtsPaused] = useState(false);
  const [ttsRate, setTtsRate] = useState<0.75 | 1 | 1.25>(1);
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsVoiceUri, setTtsVoiceUri] = useState<string>('');
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [ttsChunkProgress, setTtsChunkProgress] = useState({ current: 0, total: 0 });
  const ttsChunksRef = useRef<string[]>([]);
  const ttsChunkIndexRef = useRef(0);

  // Finish prompt & review modal state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [finishPromptDismissed, setFinishPromptDismissed] = useState(false);

  // Reading session tracking refs (pages/chapters/minutes flushed to Supabase RPC)
  const pendingPagesRef = useRef(0);
  const pendingChaptersRef = useRef(0);
  const visitedChaptersRef = useRef<Set<number>>(new Set());
  const sessionTickRef = useRef<number>(0);
  const activityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Measure available reader stage via ResizeObserver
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
      // Preserve reading position ratio when reflowing typography / mode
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

  const stopPageAudio = useCallback(() => {
    stopSpeech();
    ttsChunksRef.current = [];
    ttsChunkIndexRef.current = 0;
    setTtsPlaying(false);
    setTtsPaused(false);
    setVoiceMenuOpen(false);
    setTtsChunkProgress({ current: 0, total: 0 });
  }, []);

  // Load ranked browser voices asynchronously (handles Chrome/Safari voiceschanged)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refreshVoices = () => {
      const ranked = getRankedVoices(bookLang);
      setTtsVoices(ranked);
      const saved = getSavedVoiceUri(bookLang);
      if (saved && ranked.some((v) => v.voiceURI === saved)) {
        setTtsVoiceUri(saved);
      } else if (ranked.length > 0) {
        setTtsVoiceUri(ranked[0].voiceURI);
      } else {
        setTtsVoiceUri('');
      }
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, [bookLang]);

  const startChunkPlayback = useCallback(
    (
      chunks: string[],
      startIndex: number,
      rate: 0.75 | 1 | 1.25,
      voiceUriOverride?: string
    ) => {
      if (chunks.length === 0) return;
      ttsChunksRef.current = chunks;
      ttsChunkIndexRef.current = Math.max(0, Math.min(startIndex, chunks.length - 1));
      setTtsOpen(true);
      setTtsPlaying(true);
      setTtsPaused(false);
      setTtsChunkProgress({
        current: ttsChunkIndexRef.current + 1,
        total: chunks.length,
      });

      startSpeechChunkSession({
        chunks,
        startIndex: ttsChunkIndexRef.current,
        lang: bookLang,
        rate,
        voiceUri: voiceUriOverride ?? ttsVoiceUri,
        onChunkStart: (idx) => {
          ttsChunkIndexRef.current = idx;
          setTtsChunkProgress({ current: idx + 1, total: chunks.length });
        },
        onComplete: () => {
          ttsChunkIndexRef.current = 0;
          setTtsPlaying(false);
          setTtsPaused(false);
          setTtsChunkProgress({ current: 0, total: chunks.length });
        },
        onError: () => {
          setTtsPlaying(false);
          setTtsPaused(false);
        },
      });
    },
    [bookLang, ttsVoiceUri]
  );

  const playVisiblePageAudio = useCallback(
    (rateOverride?: 0.75 | 1 | 1.25, voiceUriOverride?: string) => {
      const article = articleRef.current;
      const vp = article?.parentElement;
      if (!article || !vp) return;

      const text = extractVisiblePageText(article, vp);
      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) return;

      startChunkPlayback(chunks, 0, rateOverride ?? ttsRate, voiceUriOverride);
    },
    [startChunkPlayback, ttsRate]
  );

  const handleRateChange = useCallback(
    (nextRate: 0.75 | 1 | 1.25) => {
      setTtsRate(nextRate);
      // If actively speaking (not paused), seamlessly restart from the CURRENT sentence at the new speed.
      if (ttsPlaying && !ttsPaused && ttsChunksRef.current.length > 0) {
        startChunkPlayback(
          ttsChunksRef.current,
          ttsChunkIndexRef.current,
          nextRate
        );
      }
      // If paused or stopped, keep paused/stopped state intact — next Play/Resume uses nextRate.
    },
    [ttsPlaying, ttsPaused, startChunkPlayback]
  );

  const handleVoiceChange = useCallback(
    (nextUri: string) => {
      setTtsVoiceUri(nextUri);
      saveVoiceUri(bookLang, nextUri);
      setVoiceMenuOpen(false);
      if (ttsPlaying && !ttsPaused && ttsChunksRef.current.length > 0) {
        startChunkPlayback(
          ttsChunksRef.current,
          ttsChunkIndexRef.current,
          ttsRate,
          nextUri
        );
      }
    },
    [bookLang, ttsPlaying, ttsPaused, ttsRate, startChunkPlayback]
  );

  const handleTogglePlayPause = useCallback(() => {
    if (!ttsPlaying) {
      // Resume from the last stopped sentence on the current page if available
      if (ttsChunksRef.current.length > 0 && ttsChunkIndexRef.current > 0) {
        startChunkPlayback(
          ttsChunksRef.current,
          ttsChunkIndexRef.current,
          ttsRate
        );
      } else {
        playVisiblePageAudio();
      }
      return;
    }

    if (ttsPaused) {
      // If user changed speed or voice while paused, restart at current sentence so new settings take effect.
      startChunkPlayback(
        ttsChunksRef.current,
        ttsChunkIndexRef.current,
        ttsRate
      );
    } else {
      pauseSpeech();
      setTtsPaused(true);
    }
  }, [ttsPlaying, ttsPaused, ttsRate, startChunkPlayback, playVisiblePageAudio]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const flushReadingActivity = useCallback(async () => {
    if (!user) return;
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
      await supabase.rpc('log_reading_activity', {
        p_book_id: bookId,
        p_pages: Math.min(50, pages),
        p_chapters: Math.min(10, chapters),
        p_minutes: Math.round(elapsedMinutes * 100) / 100,
      });
    } catch {
      // Ignore transient tracking error
    }
  }, [bookId, user]);

  const scheduleActivityFlush = useCallback(() => {
    if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    activityTimerRef.current = setTimeout(() => {
      void flushReadingActivity();
    }, 3500);
  }, [flushReadingActivity]);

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
    async (chapterIndex: number, ratioInChapter: number, chapterCount: number) => {
      if (chapterCount <= 0 || !user) return;
      const clamped = Math.max(0, Math.min(1, ratioInChapter));
      const overall = Math.min(1, (chapterIndex + clamped) / chapterCount);
      try {
        const supabase = getSupabaseClient();
        await supabase
          .from('books')
          .update({
            current_chapter_index: chapterIndex,
            scroll_progress: clamped,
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
        if (!visitedChaptersRef.current.has(index)) {
          visitedChaptersRef.current.add(index);
          if (visitedChaptersRef.current.size > 1) {
            pendingChaptersRef.current += 1;
            scheduleActivityFlush();
          }
        }
      } finally {
        setChapterLoading(false);
      }
    },
    [stopPageAudio, scheduleActivityFlush]
  );

  // Initial load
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
        sessionTickRef.current = Date.now();

        // Auto-transition want_to_read -> reading on first open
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
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
      void flushReadingActivity();
      engineRef.current?.revokeAssetUrls();
      engineRef.current = null;
    };
  }, [bookId, user, requestedChapterParam, openChapter, loadBookVocab, flushReadingActivity]);

  const savedTermsKey = useMemo(
    () => bookVocab.map((v) => v.normalized_term).sort().join('|'),
    [bookVocab]
  );

  const decoratedChapterHtml = useMemo(() => {
    if (!chapter?.html) return '';
    const terms = savedTermsKey ? savedTermsKey.split('|') : [];
    return highlightSavedTermsInHtml(chapter.html, terms);
  }, [chapter, savedTermsKey]);

  // Measure real CSS multi-column page count whenever chapter HTML, layout, or typography changes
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

  // Debounced exact page persistence
  useEffect(() => {
    if (!chapter || !engineRef.current || chapterLoading) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const chIdx = chapter.index;
    const count = engineRef.current.chapterCount;
    const ratio = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;

    saveTimerRef.current = setTimeout(() => {
      void persistProgress(chIdx, ratio, count);
    }, 900);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [chapter, chapterLoading, spreadIndex, totalSpreads, persistProgress]);

  // Flush exact page on visibility change / pagehide
  useEffect(() => {
    const flush = () => {
      if (!chapter || !engineRef.current) return;
      const ratio = totalSpreads > 1 ? spreadIndex / (totalSpreads - 1) : 0;
      void persistProgress(chapter.index, ratio, engineRef.current.chapterCount);
      void flushReadingActivity();
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
      else sessionTickRef.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
    };
  }, [chapter, spreadIndex, totalSpreads, persistProgress, flushReadingActivity]);

  const goNextPage = useCallback(() => {
    if (!chapter) return;
    stopPageAudio();
    setLookup(null);
    if (spreadIndex < totalSpreads - 1) {
      setDisableSlideAnim(false);
      setSpreadIndex((s) => s + 1);
      pendingPagesRef.current += isTwoPage ? 2 : 1;
      scheduleActivityFlush();
    } else if (chapter.index < totalChapters - 1) {
      pendingPagesRef.current += isTwoPage ? 2 : 1;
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
    scheduleActivityFlush,
  ]);

  const goPrevPage = useCallback(() => {
    if (!chapter) return;
    stopPageAudio();
    setLookup(null);
    if (spreadIndex > 0) {
      setDisableSlideAnim(false);
      setSpreadIndex((s) => s - 1);
    } else if (chapter.index > 0) {
      void openChapter(chapter.index - 1, 1, true);
    }
  }, [chapter, spreadIndex, openChapter, stopPageAudio]);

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

  // Debounced full-book search
  useEffect(() => {
    if (!searchOpen) return;
    const engine = engineRef.current;
    if (!engine) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;

    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      void engine.searchBook(trimmed).then((hits) => {
        if (active) {
          setSearchResults(hits);
          setSearching(false);
        }
      });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  // Focus search input when opening drawer
  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [searchOpen]);

  // Keyboard shortcuts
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
          void openChapter(idx, 0, false);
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
    ? Math.min(1, (chapter.index + chapterRatio) / Math.max(1, totalChapters))
    : book?.overall_progress ?? 0;

  const chapterVocab = useMemo(
    () => (chapter ? bookVocab.filter((v) => v.chapter_index === chapter.index) : []),
    [bookVocab, chapter]
  );

  const visibleDrawerVocab = vocabScope === 'chapter' ? chapterVocab : bookVocab;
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
      {/* Whisper-thin fixed progress bar */}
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

      {/* Top Reader Header (hidden in Focus Mode) */}
      {!focusMode && (
        <header
          className="z-20 shrink-0 border-b backdrop-blur-xl"
          style={{
            borderColor: 'color-mix(in srgb, var(--border) 75%, transparent)',
            backgroundColor: 'color-mix(in srgb, var(--bg) 96%, transparent)',
          }}
        >
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
            {/* Left: Back + Title + Discreet chapter steppers */}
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
                  {book.title}
                </p>
                <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                  {chapter?.title ?? 'Chapter 1'}
                </p>
              </div>

              <div
                className="hidden items-center gap-0.5 rounded-full border p-0.5 lg:flex"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
              >
                <button
                  type="button"
                  disabled={!chapter || chapter.index <= 0}
                  onClick={goPrevChapter}
                  aria-label="Previous chapter"
                  title="Previous chapter (Shift+← or [)"
                  className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:opacity-80 disabled:opacity-30 cursor-pointer"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!chapter || chapter.index >= totalChapters - 1}
                  onClick={goNextChapter}
                  aria-label="Next chapter"
                  title="Next chapter (Shift+→ or ])"
                  className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:opacity-80 disabled:opacity-30 cursor-pointer"
                  style={{ color: 'var(--ink-soft)' }}
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Right: Controls */}
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              {/* Reading mode toggle (Kindle vs Open Book) on desktop */}
              <div
                className="mr-1 hidden items-center rounded-full border p-0.5 md:flex"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
                role="group"
                aria-label="Reading mode"
              >
                <button
                  type="button"
                  onClick={() => updatePrefs({ reading_mode: 'kindle' })}
                  aria-label="Single page Kindle mode"
                  title="Kindle mode (1 page)"
                  className="flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      prefs.reading_mode === 'kindle' ? 'var(--surface-subtle)' : 'transparent',
                    color:
                      prefs.reading_mode === 'kindle' ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ reading_mode: 'book' })}
                  aria-label="Open Book two-page mode"
                  title="Open Book mode (2 pages)"
                  className="flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      prefs.reading_mode === 'book' ? 'var(--surface-subtle)' : 'transparent',
                    color:
                      prefs.reading_mode === 'book' ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>

              {/* Continuous Page TTS */}
              <button
                type="button"
                onClick={() => {
                  if (ttsOpen && ttsPlaying) {
                    stopPageAudio();
                    setTtsOpen(false);
                  } else {
                    playVisiblePageAudio();
                  }
                }}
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

              {/* Search inside book */}
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(true);
                  setTocOpen(false);
                  setSettingsOpen(false);
                  setVocabOpen(false);
                }}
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

              {/* Focus Mode */}
              <button
                type="button"
                onClick={() => {
                  setFocusMode(true);
                  setTocOpen(false);
                  setSettingsOpen(false);
                  setVocabOpen(false);
                  setSearchOpen(false);
                }}
                aria-label="Enter focus mode"
                title="Focus mode (F)"
                className="hidden h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80 cursor-pointer sm:flex"
                style={{ color: 'var(--ink)' }}
              >
                <Maximize2 className="h-4 w-4" strokeWidth={1.7} />
              </button>

              {/* TOC */}
              <button
                type="button"
                onClick={() => {
                  setTocOpen(true);
                  setSettingsOpen(false);
                  setVocabOpen(false);
                  setSearchOpen(false);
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

              {/* Reading Studio */}
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen((v) => !v);
                  setTocOpen(false);
                  setVocabOpen(false);
                  setSearchOpen(false);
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

              {/* Book Vocabulary */}
              <button
                type="button"
                onClick={() => {
                  setVocabScope('all');
                  setVocabOpen(true);
                  setTocOpen(false);
                  setSettingsOpen(false);
                  setSearchOpen(false);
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
      )}

      {/* Paginated Reading Stage (strictly bounded to viewport height) */}
      <main
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-2 sm:px-6"
      >
        {/* Discreet side page-turn buttons on desktop */}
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

            {/* Strict horizontal/vertical clipped viewport window */}
            <div
              className="relative overflow-hidden"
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
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                dangerouslySetInnerHTML={{ __html: decoratedChapterHtml }}
              />
            </div>
          </div>
        )}

        {/* Floating TTS Control Bar */}
        {ttsOpen && (
          <div
            role="region"
            aria-label="Audio playback controls"
            className="animate-popover-in absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 py-1.5 backdrop-blur-md sm:gap-2"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'color-mix(in srgb, var(--surface) 96%, transparent)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <button
              type="button"
              onClick={handleTogglePlayPause}
              aria-label={ttsPlaying && !ttsPaused ? 'Pause audio' : 'Play audio'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: '#FCFBF8' }}
            >
              {ttsPlaying && !ttsPaused ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                stopPageAudio();
                setTtsOpen(false);
              }}
              aria-label="Stop audio"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
            >
              <Square className="h-3 w-3" />
            </button>

            {ttsChunkProgress.total > 1 && (
              <span
                className="hidden text-[10px] font-medium tabular-nums sm:inline"
                style={{ color: 'var(--muted)' }}
              >
                {ttsChunkProgress.current}/{ttsChunkProgress.total}
              </span>
            )}

            <div className="mx-0.5 h-4 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border)' }} />

            <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Playback speed">
              {([0.75, 1, 1.25] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  aria-pressed={ttsRate === rate}
                  onClick={() => handleRateChange(rate)}
                  aria-label={`Set playback speed to ${rate}x`}
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums cursor-pointer"
                  style={{
                    backgroundColor:
                      ttsRate === rate ? 'var(--surface-subtle)' : 'transparent',
                    color: ttsRate === rate ? 'var(--ink)' : 'var(--muted)',
                  }}
                >
                  {rate}x
                </button>
              ))}
            </div>

            {ttsVoices.length > 0 && (
              <>
                <div className="mx-0.5 h-4 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border)' }} />
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={voiceMenuOpen}
                    onClick={() => setVoiceMenuOpen((v) => !v)}
                    aria-label="Choose reading voice"
                    title="Choose reading voice"
                    className="max-w-[96px] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer sm:max-w-[130px]"
                    style={{
                      borderColor: voiceMenuOpen ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink-soft)',
                    }}
                  >
                    {(() => {
                      const activeVoice = ttsVoices.find((v) => v.voiceURI === ttsVoiceUri);
                      return activeVoice ? formatVoiceLabel(activeVoice) : 'Voice';
                    })()}
                  </button>

                  {voiceMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Available voices"
                      className="animate-popover-in absolute bottom-9 right-0 z-30 max-h-60 w-64 overflow-y-auto rounded-2xl border p-1.5"
                      style={{
                        borderColor: 'var(--border-strong)',
                        backgroundColor: 'var(--surface)',
                        boxShadow: 'var(--shadow-lg)',
                      }}
                    >
                      <p
                        className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em]"
                        style={{ color: 'var(--muted)' }}
                      >
                        Browser voices ({bookLang.toUpperCase()})
                      </p>
                      {ttsVoices.slice(0, 14).map((voice) => {
                        const selected = voice.voiceURI === ttsVoiceUri;
                        return (
                          <button
                            key={voice.voiceURI}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => handleVoiceChange(voice.voiceURI)}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
                            style={{
                              backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                              color: selected ? 'var(--accent)' : 'var(--ink)',
                            }}
                          >
                            <span className="truncate font-medium">
                              {formatVoiceLabel(voice)}
                            </span>
                            <span className="shrink-0 text-[10px] opacity-65">
                              {voice.lang}
                            </span>
                          </button>
                        );
                      })}
                      <p
                        className="mt-1 border-t px-2.5 pb-1 pt-2 text-[10px] leading-snug"
                        style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                      >
                        Tip: Microsoft Edge offers free Natural voices; on macOS, download Enhanced/Premium voices in Accessibility → Spoken Content.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Focus Mode subtle exit pill */}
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

        {/* Discreet end-of-book rating prompt */}
        {isAtEndOfBook && !finishPromptDismissed && !ttsOpen && !focusMode && (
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
                Mark finished & leave a quick rating?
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

      {/* Bottom Pagination Footer (hidden in Focus Mode) */}
      {!focusMode && chapter && (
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
              onClick={goPrevPage}
              aria-label="Previous page"
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-opacity hover:opacity-75 disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--ink-soft)' }}
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>

            <div className="flex min-w-0 items-center gap-3">
              <span className="truncate tabular-nums" style={{ color: 'var(--muted)' }}>
                {isTwoPage && currentPageEnd > currentPageStart
                  ? `Pages ${currentPageStart}–${currentPageEnd} of ${totalPages}`
                  : `Page ${currentPageStart} of ${totalPages}`}{' '}
                · Chapter {chapter.index + 1} of {totalChapters}
              </span>

              {chapterVocab.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setVocabScope('chapter');
                    setVocabOpen(true);
                    setTocOpen(false);
                    setSettingsOpen(false);
                    setSearchOpen(false);
                  }}
                  className="hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  <Bookmark className="h-3 w-3" />
                  <span>Review {chapterVocab.length} chapter</span>
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!canGoNextPage}
              onClick={goNextPage}
              aria-label="Next page"
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-opacity hover:opacity-75 disabled:opacity-30 cursor-pointer"
              style={{ color: 'var(--ink-soft)' }}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      )}

      {/* Full-Book Search Drawer */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.25)' }}
            onClick={() => setSearchOpen(false)}
          />
          <aside
            role="dialog"
            aria-label="Search inside book"
            className="relative z-10 flex h-full w-96 max-w-[90vw] flex-col border-l p-5"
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
                  Search in Book
                </p>
                <p className="mt-0.5 truncate font-editorial text-lg font-medium">
                  {book.title}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close search drawer"
                onClick={() => setSearchOpen(false)}
                className="rounded-full p-1.5 hover:opacity-70 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative mt-4">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--muted)' }}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  if (next.trim().length < 2) {
                    setSearchResults([]);
                    setSearching(false);
                  }
                }}
                placeholder="Find a word or passage…"
                aria-label="Search query"
                className="w-full rounded-full border py-2 pl-10 pr-4 text-sm outline-none focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--ink)',
                }}
              />
            </div>

            <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
              {searching ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--muted)' }} />
                </div>
              ) : searchQuery.trim().length < 2 ? (
                <p className="py-10 text-center text-xs" style={{ color: 'var(--muted)' }}>
                  Type at least 2 characters to search across all chapters.
                </p>
              ) : searchResults.length === 0 ? (
                <p className="py-10 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  No matches found for “{searchQuery}”.
                </p>
              ) : (
                searchResults.map((hit, idx) => (
                  <button
                    key={`${hit.chapterIndex}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      void openChapter(hit.chapterIndex, hit.charRatio, false);
                    }}
                    className="w-full rounded-2xl border p-3.5 text-left transition-colors hover:border-[var(--accent)] cursor-pointer"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                    }}
                  >
                    <p
                      className="text-[10px] font-semibold uppercase tracking-[0.14em]"
                      style={{ color: 'var(--accent)' }}
                    >
                      Ch. {hit.chapterIndex + 1} · {hit.chapterTitle}
                    </p>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--ink-soft)' }}
                    >
                      {renderSnippetHighlight(hit.snippet, hit.matchText)}
                    </p>
                  </button>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Reading Studio Side Drawer */}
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

            <div className="flex-1 space-y-6 overflow-y-auto pt-5">
              {/* Reading Mode (Kindle vs Open Book) */}
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Layout Mode
                </p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {([
                    { id: 'kindle', label: 'Kindle (1 page)' },
                    { id: 'book', label: 'Open Book (2)' },
                  ] as Array<{ id: ReadingMode; label: string }>).map((opt) => {
                    const active = prefs.reading_mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updatePrefs({ reading_mode: opt.id })}
                        className="rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer"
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

              {/* Book Language Override */}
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

              {/* Column measure (Kindle single-page mode) */}
              {prefs.reading_mode === 'kindle' && (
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
              )}

              {/* Compact keyboard shortcut legend */}
              <div
                className="border-t pt-4 text-[11px] space-y-1.5"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <div className="flex justify-between">
                  <span>Turn page</span>
                  <span>
                    <span className="keycap">←</span> <span className="keycap">→</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Prev / Next chapter</span>
                  <span>
                    <span className="keycap">[</span> <span className="keycap">]</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Contents / Search / Focus</span>
                  <span>
                    <span className="keycap">T</span> <span className="keycap">/</span>{' '}
                    <span className="keycap">F</span>
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TOC Drawer */}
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
                      void openChapter(item.chapterIndex, 0, false);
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

      {/* Book Vocabulary Drawer */}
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
            <div className="border-b px-5 py-5" style={{ borderColor: 'var(--border)' }}>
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

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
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
