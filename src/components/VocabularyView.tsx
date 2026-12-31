'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Volume2,
  Trash2,
  Layers,
  ListFilter,
  BookOpen,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { speakEnglish } from '@/lib/selection';
import { ContextQuiz } from '@/components/ContextQuiz';
import { ExportMenu } from '@/components/ExportMenu';
import {
  computeNextReview,
  formatReviewDue,
  getEnglishDisplayTerm,
  getPortugueseDisplayTerm,
  isDueForReview,
  previewNextIntervalDays,
} from '@/lib/srs';
import type { MasteryStatus, VocabEntry, VocabKind } from '@/types/reader';

const MASTERY_LABELS: Record<MasteryStatus, string> = {
  learning: 'Learning',
  reviewing: 'Reviewing',
  mastered: 'Mastered',
};

const MASTERY_ORDER: MasteryStatus[] = ['learning', 'reviewing', 'mastered'];

function highlightTerm(sentence: string, term: string) {
  if (!term) return sentence;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = sentence.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === term.toLowerCase() ? (
      <mark
        key={i}
        className="rounded px-1 font-medium"
        style={{ backgroundColor: 'var(--highlight)', color: 'var(--ink)' }}
      >
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export function VocabularyView() {
  const { user } = useUserSession();
  const [entries, setEntries] = useState<VocabEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [masteryFilter, setMasteryFilter] = useState<'all' | MasteryStatus>('all');
  const [kindFilter, setKindFilter] = useState<'all' | VocabKind>('all');
  const [mode, setMode] = useState<'list' | 'flashcards' | 'quiz'>('list');

  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('vocab_entries')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
        if (!error && data && active) {
          setEntries(data as VocabEntry[]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const books = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of entries) {
      if (e.book_id && e.book_title) map.set(e.book_id, e.book_title);
    }
    return Array.from(map.entries());
  }, [entries]);

  const counts = useMemo(() => {
    let learning = 0;
    let reviewing = 0;
    let mastered = 0;
    let due = 0;
    let words = 0;
    let phrases = 0;
    for (const e of entries) {
      if (e.mastery === 'mastered') mastered++;
      else if (e.mastery === 'reviewing') reviewing++;
      else learning++;
      if (isDueForReview(e)) due++;
      if (e.entry_kind === 'phrase' || e.is_phrase) phrases++;
      else words++;
    }
    return { total: entries.length, learning, reviewing, mastered, due, words, phrases };
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (bookFilter !== 'all' && e.book_id !== bookFilter) return false;
      if (masteryFilter !== 'all' && e.mastery !== masteryFilter) return false;
      const isPhraseEntry = e.entry_kind === 'phrase' || e.is_phrase;
      if (kindFilter === 'word' && isPhraseEntry) return false;
      if (kindFilter === 'phrase' && !isPhraseEntry) return false;
      if (!q) return true;
      return (
        e.term.toLowerCase().includes(q) ||
        e.translation_pt.toLowerCase().includes(q) ||
        e.context_sentence.toLowerCase().includes(q)
      );
    });
  }, [entries, search, bookFilter, masteryFilter, kindFilter]);

  // Prioritize due cards first in Flashcards SRS review queue
  const flashcardQueue = useMemo(() => {
    const now = new Date();
    return [...filtered].sort((a, b) => {
      const aDue = isDueForReview(a, now) ? 0 : 1;
      const bDue = isDueForReview(b, now) ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      const aTime = new Date(a.next_review_at || 0).getTime();
      const bTime = new Date(b.next_review_at || 0).getTime();
      return aTime - bTime;
    });
  }, [filtered]);

  const updateMastery = useCallback(
    async (entry: VocabEntry, mastery: MasteryStatus) => {
      if (!user) return;
      const { intervalDays, nextReviewAt } = computeNextReview(entry.interval_days, mastery);
      setEntries((prev) =>
        prev.map((e) =>
          e.id === entry.id
            ? { ...e, mastery, interval_days: intervalDays, next_review_at: nextReviewAt }
            : e
        )
      );
      const supabase = getSupabaseClient();
      await supabase
        .from('vocab_entries')
        .update({
          mastery,
          interval_days: intervalDays,
          next_review_at: nextReviewAt,
        })
        .eq('id', entry.id)
        .eq('user_id', user.id);
    },
    [user]
  );

  const toggleEntryKind = useCallback(
    async (entry: VocabEntry) => {
      if (!user) return;
      const currentlyPhrase = entry.entry_kind === 'phrase' || entry.is_phrase;
      const nextKind: VocabKind = currentlyPhrase ? 'word' : 'phrase';
      const nextIsPhrase = nextKind === 'phrase';
      setEntries((prev) =>
        prev.map((e) =>
          e.id === entry.id
            ? { ...e, entry_kind: nextKind, is_phrase: nextIsPhrase }
            : e
        )
      );
      const supabase = getSupabaseClient();
      await supabase
        .from('vocab_entries')
        .update({ entry_kind: nextKind, is_phrase: nextIsPhrase })
        .eq('id', entry.id)
        .eq('user_id', user.id);
    },
    [user]
  );

  const deleteEntry = async (id: string) => {
    if (!user) return;
    setEntries((prev) => prev.filter((e) => e.id !== id));
    const supabase = getSupabaseClient();
    await supabase.from('vocab_entries').delete().eq('id', id).eq('user_id', user.id);
  };

  const activeCard = flashcardQueue[cardIndex] ?? flashcardQueue[0] ?? null;
  const safeCardIndex = activeCard ? flashcardQueue.indexOf(activeCard) : 0;

  useEffect(() => {
    if (mode !== 'flashcards' || !activeCard || flashcardQueue.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (e.key === 'ArrowRight') {
        setRevealed(false);
        setCardIndex((i) => (i + 1) % flashcardQueue.length);
      } else if (e.key === 'ArrowLeft') {
        setRevealed(false);
        setCardIndex((i) => (i - 1 + flashcardQueue.length) % flashcardQueue.length);
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        const nextStatus = MASTERY_ORDER[Number(e.key) - 1];
        void updateMastery(activeCard, nextStatus);
        setRevealed(false);
        setCardIndex(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, activeCard, flashcardQueue.length, updateMastery]);

  const resetDeck = () => {
    setCardIndex(0);
    setRevealed(false);
  };

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-24 pt-10 sm:px-8 sm:pt-12 animate-fade-up">
      {/* Header row */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: 'var(--accent)' }}
          >
            Active Lexicon
          </p>
          <h1 className="font-editorial mt-1.5 text-4xl font-medium tracking-[-0.025em] sm:text-[44px]">
            Vocabulary
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {entries.length > 0 && (
            <ExportMenu entries={entries} />
          )}
          {entries.length > 0 && (
            <span
              className="rounded-full border px-3 py-1 text-xs font-medium tabular-nums"
              style={{
                borderColor: counts.due > 0 ? 'var(--accent)' : 'var(--border)',
                backgroundColor:
                  counts.due > 0 ? 'var(--accent-soft)' : 'var(--surface)',
                color: counts.due > 0 ? 'var(--accent)' : 'var(--muted)',
              }}
            >
              {counts.due > 0 ? `${counts.due} due today` : 'All caught up'}
            </span>
          )}

          <div
            className="inline-flex flex-wrap rounded-full border p-1"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('list');
                resetDeck();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:px-3.5 sm:text-[13px]"
              style={{
                backgroundColor: mode === 'list' ? 'var(--surface-subtle)' : 'transparent',
                color: mode === 'list' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <ListFilter className="h-3.5 w-3.5" />
              Notebook
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('flashcards');
                resetDeck();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:px-3.5 sm:text-[13px]"
              style={{
                backgroundColor:
                  mode === 'flashcards' ? 'var(--surface-subtle)' : 'transparent',
                color: mode === 'flashcards' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <Layers className="h-3.5 w-3.5" />
              Flashcards
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('quiz');
                resetDeck();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:px-3.5 sm:text-[13px]"
              style={{
                backgroundColor:
                  mode === 'quiz' ? 'var(--surface-subtle)' : 'transparent',
                color: mode === 'quiz' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Context Quiz
            </button>
          </div>
        </div>
      </div>

      {/* Quiet editorial stats strip */}
      {entries.length > 0 && (
        <div
          className="mt-8 grid grid-cols-3 border-y py-5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <p className="font-editorial text-3xl font-medium tabular-nums">
              {counts.total}
            </p>
            <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
              Saved
            </p>
          </div>
          <div className="border-l pl-5 sm:pl-8" style={{ borderColor: 'var(--border)' }}>
            <p className="font-editorial text-3xl font-medium tabular-nums">
              {counts.due}
            </p>
            <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
              Due today
            </p>
          </div>
          <div className="border-l pl-5 sm:pl-8" style={{ borderColor: 'var(--border)' }}>
            <p
              className="font-editorial text-3xl font-medium tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              {counts.mastered}
            </p>
            <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
              Mastered
            </p>
          </div>
        </div>
      )}

      {/* Search + segmented pills */}
      {entries.length > 0 && (
        <div className="mt-7 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative w-full md:flex-1">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--muted)' }}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  resetDeck();
                }}
                placeholder="Search words or excerpts…"
                aria-label="Search vocabulary"
                className="w-full rounded-full border py-2.5 pl-11 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--ink)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: 'All', count: counts.total },
                { id: 'learning', label: 'Learning', count: counts.learning },
                { id: 'reviewing', label: 'Reviewing', count: counts.reviewing },
                { id: 'mastered', label: 'Mastered', count: counts.mastered },
              ] as Array<{ id: 'all' | MasteryStatus; label: string; count: number }>).map((pill) => {
                const active = masteryFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => {
                      setMasteryFilter(pill.id);
                      resetDeck();
                    }}
                    className="shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition-all cursor-pointer"
                    style={{
                      borderColor: active ? 'var(--ink)' : 'var(--border)',
                      backgroundColor: active ? 'var(--ink)' : 'var(--surface)',
                      color: active ? 'var(--bg)' : 'var(--ink-soft)',
                    }}
                  >
                    {pill.label}{' '}
                    <span className="opacity-65 tabular-nums">{pill.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by entry kind">
            {(
              [
                { id: 'all', label: 'All types', count: counts.total },
                { id: 'word', label: 'Words', count: counts.words },
                { id: 'phrase', label: 'Phrases & Phrasal Verbs', count: counts.phrases },
              ] as Array<{ id: 'all' | VocabKind; label: string; count: number }>
            ).map((pill) => {
              const active = kindFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setKindFilter(pill.id);
                    resetDeck();
                  }}
                  className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                    color: active ? 'var(--accent)' : 'var(--muted)',
                  }}
                >
                  {pill.label}{' '}
                  <span className="opacity-70 tabular-nums">{pill.count}</span>
                </button>
              );
            })}
          </div>

          {books.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setBookFilter('all');
                  resetDeck();
                }}
                className="shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor:
                    bookFilter === 'all' ? 'var(--accent-soft)' : 'transparent',
                  color: bookFilter === 'all' ? 'var(--accent)' : 'var(--muted)',
                }}
              >
                All books
              </button>
              {books.map(([id, title]) => {
                const active = bookFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setBookFilter(id);
                      resetDeck();
                    }}
                    className="shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--muted)',
                    }}
                  >
                    {title}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid w-full gap-5 sm:grid-cols-2">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 w-full animate-pulse rounded-3xl border"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="editorial-card mt-10 rounded-3xl px-6 py-16 text-center">
          <p className="font-editorial text-3xl font-medium">
            {entries.length === 0 ? 'Your notebook is waiting' : 'No matching entries'}
          </p>
          <p
            className="mx-auto mt-2 max-w-sm text-sm leading-relaxed"
            style={{ color: 'var(--muted)' }}
          >
            {entries.length === 0
              ? 'Open a book in your library and click any word or phrase to save it with its original context.'
              : 'Try adjusting your search or filter pills.'}
          </p>
          {entries.length === 0 && (
            <Link
              href="/"
              className="mt-7 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium"
              style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
            >
              <BookOpen className="h-4 w-4" />
              Go to library
            </Link>
          )}
        </div>
      ) : mode === 'list' ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {filtered.map((entry) => {
            const englishTerm = getEnglishDisplayTerm(entry);
            const ptTerm = getPortugueseDisplayTerm(entry);
            const dueLabel = formatReviewDue(entry.next_review_at);
            const isDue = isDueForReview(entry);

            return (
              <article
                key={entry.id}
                className="editorial-card group flex flex-col rounded-3xl p-6 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--ink-soft)',
                        }}
                      >
                        {entry.direction === 'pt-en' ? 'PT→EN' : 'EN→PT'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void toggleEntryKind(entry)}
                        title="Toggle Word / Phrase classification"
                        className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition-opacity hover:opacity-80 cursor-pointer"
                        style={{
                          backgroundColor:
                            entry.entry_kind === 'phrase' || entry.is_phrase
                              ? 'var(--accent-soft)'
                              : 'var(--bg)',
                          color:
                            entry.entry_kind === 'phrase' || entry.is_phrase
                              ? 'var(--accent)'
                              : 'var(--muted)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        {entry.entry_kind === 'phrase' || entry.is_phrase
                          ? 'Phrase'
                          : 'Word'}
                      </button>
                      <span
                        className="text-[10px] font-medium tabular-nums"
                        style={{
                          color: isDue ? 'var(--accent)' : 'var(--muted)',
                        }}
                      >
                        {dueLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-editorial text-[24px] font-medium leading-tight tracking-[-0.015em]">
                        {englishTerm}
                      </h2>
                      <button
                        type="button"
                        onClick={() => speakEnglish(englishTerm)}
                        aria-label={`Pronounce ${englishTerm} in English`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors hover:opacity-75 cursor-pointer"
                        style={{
                          borderColor: 'var(--border)',
                          backgroundColor: 'var(--bg)',
                          color: 'var(--ink)',
                        }}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {(entry.phonetic || entry.part_of_speech) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        {entry.phonetic && (
                          <span
                            className="rounded-md px-1.5 py-0.5 font-mono text-[11px]"
                            style={{
                              backgroundColor: 'var(--surface-subtle)',
                              color: 'var(--ink-soft)',
                            }}
                          >
                            {entry.phonetic}
                          </span>
                        )}
                        {entry.part_of_speech && (
                          <span
                            className="text-xs font-medium"
                            style={{ color: 'var(--muted)' }}
                          >
                            {entry.part_of_speech}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void deleteEntry(entry.id)}
                    aria-label={`Delete ${englishTerm}`}
                    className="rounded-full p-1.5 opacity-45 transition-opacity hover:opacity-100 cursor-pointer"
                    style={{ color: 'var(--muted)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <p
                  className="mt-4 text-lg font-medium not-italic leading-snug"
                  style={{ color: 'var(--accent)' }}
                >
                  {ptTerm}
                </p>

                {entry.definition_en && (
                  <p
                    className="mt-1.5 text-[14px] not-italic leading-relaxed"
                    style={{ color: 'var(--ink-soft)' }}
                  >
                    {entry.definition_en}
                  </p>
                )}

                {entry.context_sentence && (
                  <blockquote
                    className="mt-4 border-l-2 pl-3.5 text-[13.5px] not-italic leading-relaxed"
                    style={{ borderColor: 'var(--accent)', color: 'var(--muted)' }}
                  >
                    “{highlightTerm(entry.context_sentence, entry.term)}”
                  </blockquote>
                )}

                <div
                  className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs"
                  style={{ borderColor: 'var(--border)', marginTop: '20px' }}
                >
                  {entry.book_id ? (
                    <Link
                      href={`/read/${entry.book_id}?chapter=${entry.chapter_index}`}
                      className="inline-flex min-w-0 items-center gap-1 truncate font-medium transition-opacity hover:opacity-70"
                      style={{ color: 'var(--muted)' }}
                    >
                      <span className="truncate">{entry.book_title || 'Book'}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </Link>
                  ) : (
                    <span className="truncate" style={{ color: 'var(--muted)' }}>
                      {entry.book_title || 'Saved'}
                    </span>
                  )}

                  <div
                    className="inline-flex rounded-full border p-0.5"
                    style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                  >
                    {MASTERY_ORDER.map((status) => {
                      const active = entry.mastery === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => void updateMastery(entry, status)}
                          className="rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor: active
                              ? status === 'mastered'
                                ? 'var(--accent-soft)'
                                : 'var(--surface)'
                              : 'transparent',
                            color: active
                              ? status === 'mastered'
                                ? 'var(--accent)'
                                : 'var(--ink)'
                              : 'var(--muted)',
                            boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                          }}
                        >
                          {MASTERY_LABELS[status]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : mode === 'quiz' ? (
        <ContextQuiz
          entries={filtered}
          allEntries={entries}
          onGrade={updateMastery}
        />
      ) : activeCard ? (
        <div className="mx-auto mt-10 max-w-xl">
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
            style={{ color: 'var(--muted)' }}
          >
            <div className="flex items-center gap-2">
              <span className="uppercase tracking-[0.18em]">
                Card {safeCardIndex + 1} of {flashcardQueue.length}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em]"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink-soft)',
                }}
              >
                {activeCard.direction === 'pt-en' ? 'PT→EN' : 'EN→PT'}
              </span>
            </div>
            <span
              className="font-medium"
              style={{
                color: isDueForReview(activeCard) ? 'var(--accent)' : 'var(--muted)',
              }}
            >
              {formatReviewDue(activeCard.next_review_at)} · {MASTERY_LABELS[activeCard.mastery]}
            </span>
          </div>

          <div className="relative pb-4">
            {flashcardQueue.length > 2 && (
              <div
                className="pointer-events-none absolute inset-x-6 bottom-0 top-4 rounded-3xl border opacity-55"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface-subtle)',
                }}
              />
            )}
            {flashcardQueue.length > 1 && (
              <div
                className="pointer-events-none absolute inset-x-3 bottom-2 top-2 rounded-3xl border opacity-80"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--surface)',
                }}
              />
            )}

            <div
              onClick={() => setRevealed((r) => !r)}
              className="relative flex min-h-[320px] flex-col items-center justify-center rounded-3xl border p-8 text-center transition-all duration-200 cursor-pointer sm:p-10"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--surface)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="flex items-center gap-3">
                <h2 className="font-editorial text-4xl font-medium tracking-[-0.02em] sm:text-5xl">
                  {getEnglishDisplayTerm(activeCard)}
                </h2>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakEnglish(getEnglishDisplayTerm(activeCard));
                  }}
                  aria-label={`Pronounce ${getEnglishDisplayTerm(activeCard)} in English`}
                  className="flex h-10 w-10 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--ink)',
                  }}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              {activeCard.phonetic && (
                <p
                  className="mt-2 rounded-md px-2 py-0.5 font-mono text-xs"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--ink-soft)',
                  }}
                >
                  {activeCard.phonetic}
                </p>
              )}

              {revealed ? (
                <div
                  className="animate-fade-up mt-7 w-full border-t pt-7"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <p
                    className="text-2xl font-medium not-italic"
                    style={{ color: 'var(--accent)' }}
                  >
                    {getPortugueseDisplayTerm(activeCard)}
                  </p>
                  {activeCard.definition_en && (
                    <p
                      className="mt-2 text-[15px] not-italic leading-relaxed"
                      style={{ color: 'var(--ink-soft)' }}
                    >
                      {activeCard.definition_en}
                    </p>
                  )}
                  {activeCard.context_sentence && (
                    <p
                      className="mt-5 text-sm not-italic leading-relaxed"
                      style={{ color: 'var(--muted)' }}
                    >
                      “{highlightTerm(activeCard.context_sentence, activeCard.term)}”
                    </p>
                  )}
                </div>
              ) : (
                <p
                  className="mt-10 inline-flex items-center gap-1.5 text-xs"
                  style={{ color: 'var(--muted)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Click card or press Space to reveal
                </p>
              )}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {MASTERY_ORDER.map((status, idx) => {
              const active = activeCard.mastery === status;
              const nextDays = previewNextIntervalDays(activeCard.interval_days, status);
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    void updateMastery(activeCard, status);
                    setRevealed(false);
                    setCardIndex(0);
                  }}
                  className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-all hover:opacity-85 cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border-strong)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--surface)',
                    color: active ? 'var(--accent)' : 'var(--ink)',
                  }}
                >
                  <span className="keycap">{idx + 1}</span>
                  <span>{MASTERY_LABELS[status]}</span>
                  <span className="text-[10px] opacity-65 tabular-nums">{nextDays}d</span>
                </button>
              );
            })}
          </div>

          <div className="mt-7 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                setCardIndex((i) => (i - 1 + flashcardQueue.length) % flashcardQueue.length);
              }}
              aria-label="Previous flashcard"
              className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium cursor-pointer hover:opacity-80"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>

            <div className="hidden items-center gap-2 text-[11px] sm:flex" style={{ color: 'var(--muted)' }}>
              <span className="keycap">Space</span>
              <span>flip</span>
              <span className="ml-2 keycap">←</span>
              <span className="keycap">→</span>
              <span>navigate</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                setCardIndex((i) => (i + 1) % flashcardQueue.length);
              }}
              aria-label="Next flashcard"
              className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-medium cursor-pointer hover:opacity-80"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--surface)',
              }}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
