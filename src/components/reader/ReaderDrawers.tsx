'use client';

import Link from 'next/link';
import { Loader2, Minus, Plus, Search, Volume2, X } from 'lucide-react';
import { speakEnglish } from '@/lib/selection';
import { getEnglishDisplayTerm, getPortugueseDisplayTerm } from '@/lib/srs';
import type {
  BookLanguage,
  BookSearchResult,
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

interface ReaderDrawersProps {
  bookTitle: string;
  bookLang: BookLanguage;
  chapterIndex: number;
  tocItems: TocItem[];
  prefs: ReaderPreferences;
  searchOpen: boolean;
  settingsOpen: boolean;
  tocOpen: boolean;
  vocabOpen: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  searchResults: BookSearchResult[];
  searching: boolean;
  vocabScope: 'all' | 'chapter';
  bookVocab: VocabEntry[];
  chapterVocab: VocabEntry[];
  onCloseSearch: () => void;
  onCloseSettings: () => void;
  onCloseToc: () => void;
  onCloseVocab: () => void;
  onSearchQueryChange: (next: string) => void;
  onOpenChapter: (index: number, ratio?: number) => void;
  onUpdatePrefs: (patch: Partial<ReaderPreferences>) => void;
  onUpdateBookLanguage: (lang: BookLanguage) => void;
  onSetVocabScope: (scope: 'all' | 'chapter') => void;
}

export function ReaderDrawers({
  bookTitle,
  bookLang,
  chapterIndex,
  tocItems,
  prefs,
  searchOpen,
  settingsOpen,
  tocOpen,
  vocabOpen,
  searchInputRef,
  searchQuery,
  searchResults,
  searching,
  vocabScope,
  bookVocab,
  chapterVocab,
  onCloseSearch,
  onCloseSettings,
  onCloseToc,
  onCloseVocab,
  onSearchQueryChange,
  onOpenChapter,
  onUpdatePrefs,
  onUpdateBookLanguage,
  onSetVocabScope,
}: ReaderDrawersProps) {
  const visibleDrawerVocab = vocabScope === 'chapter' ? chapterVocab : bookVocab;

  return (
    <>
      {searchOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.25)' }}
            onClick={onCloseSearch}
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
                  {bookTitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close search drawer"
                onClick={onCloseSearch}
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
                onChange={(e) => onSearchQueryChange(e.target.value)}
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
                      onCloseSearch();
                      onOpenChapter(hit.chapterIndex, hit.charRatio);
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

      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.25)' }}
            onClick={onCloseSettings}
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
                onClick={onCloseSettings}
                aria-label="Close reading studio"
                className="rounded-full p-1.5 hover:opacity-70 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto pt-5">
              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Layout Mode
                </p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {(
                    [
                      { id: 'kindle', label: 'Kindle (1 page)' },
                      { id: 'book', label: 'Open Book (2)' },
                    ] as Array<{ id: ReadingMode; label: string }>
                  ).map((opt) => {
                    const active = prefs.reading_mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ reading_mode: opt.id })}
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

              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Book Language &amp; Lookup Direction
                </p>
                <div
                  className="grid grid-cols-2 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {(
                    [
                      { id: 'en', label: 'EN → PT-BR' },
                      { id: 'pt', label: 'PT-BR → EN' },
                    ] as Array<{ id: BookLanguage; label: string }>
                  ).map((opt) => {
                    const active = bookLang === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateBookLanguage(opt.id)}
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

              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Paper
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'light', label: 'Paper', bg: '#F6F3EC', ink: '#191714' },
                      { id: 'sepia', label: 'Sepia', bg: '#EFE6D2', ink: '#33271C' },
                      { id: 'dark', label: 'Night', bg: '#161513', ink: '#EAE5DC' },
                    ] as Array<{ id: ReaderTheme; label: string; bg: string; ink: string }>
                  ).map((t) => {
                    const active = prefs.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ theme: t.id })}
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

              <div>
                <p className="mb-2 text-xs font-medium" style={{ color: 'var(--ink-soft)' }}>
                  Typeface
                </p>
                <div
                  className="grid grid-cols-3 gap-1 rounded-xl border p-1"
                  style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                >
                  {(
                    [
                      { id: 'serif', label: 'Editorial' },
                      { id: 'georgia', label: 'Classic' },
                      { id: 'sans', label: 'Sans' },
                    ] as Array<{ id: ReaderFontFamily; label: string }>
                  ).map((f) => {
                    const active = prefs.font_family === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onUpdatePrefs({ font_family: f.id })}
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
                    onClick={() =>
                      onUpdatePrefs({ font_size: Math.max(14, prefs.font_size - 1) })
                    }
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
                    onChange={(e) => onUpdatePrefs({ font_size: Number(e.target.value) })}
                    className="editorial-range flex-1"
                  />
                  <button
                    type="button"
                    aria-label="Increase font size"
                    onClick={() =>
                      onUpdatePrefs({ font_size: Math.min(28, prefs.font_size + 1) })
                    }
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-75"
                    style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg)' }}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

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
                        onClick={() => onUpdatePrefs({ line_height: opt.val })}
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
                    onChange={(e) => onUpdatePrefs({ column_width: Number(e.target.value) })}
                    className="editorial-range"
                  />
                </div>
              )}

              <div
                className="space-y-1.5 border-t pt-4 text-[11px]"
                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
              >
                <div className="flex justify-between">
                  <span>Turn page / swipe</span>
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

      {tocOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 backdrop-blur-[2px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.35)' }}
            onClick={onCloseToc}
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
                  {bookTitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close table of contents"
                onClick={onCloseToc}
                className="shrink-0 rounded-full p-1.5 cursor-pointer hover:opacity-75"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {tocItems.map((item) => {
                const active = chapterIndex === item.chapterIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onCloseToc();
                      onOpenChapter(item.chapterIndex, 0);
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

      {vocabOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 backdrop-blur-[2px]"
            style={{ backgroundColor: 'rgba(18, 18, 17, 0.35)' }}
            onClick={onCloseVocab}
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
                  onClick={onCloseVocab}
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
                  onClick={() => onSetVocabScope('all')}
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
                  onClick={() => onSetVocabScope('chapter')}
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
    </>
  );
}
