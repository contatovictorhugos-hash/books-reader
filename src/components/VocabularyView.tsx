'use client';

import { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { speakEnglish } from '@/lib/selection';
import type { MasteryStatus, VocabEntry } from '@/types/reader';

const MASTERY_LABELS: Record<MasteryStatus, string> = {
  learning: 'Learning',
  reviewing: 'Reviewing',
  mastered: 'Mastered',
};

function highlightTerm(sentence: string, term: string) {
  if (!term) return sentence;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = sentence.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === term.toLowerCase() ? (
      <mark
        key={i}
        className="rounded px-0.5 font-medium"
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
  const [entries, setEntries] = useState<VocabEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [masteryFilter, setMasteryFilter] = useState<'all' | MasteryStatus>('all');
  const [mode, setMode] = useState<'list' | 'flashcards'>('list');

  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from('vocab_entries')
          .select('*')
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
  }, []);

  const books = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of entries) {
      if (e.book_id && e.book_title) map.set(e.book_id, e.book_title);
    }
    return Array.from(map.entries());
  }, [entries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (bookFilter !== 'all' && e.book_id !== bookFilter) return false;
      if (masteryFilter !== 'all' && e.mastery !== masteryFilter) return false;
      if (!q) return true;
      return (
        e.term.toLowerCase().includes(q) ||
        e.translation_pt.toLowerCase().includes(q) ||
        e.context_sentence.toLowerCase().includes(q)
      );
    });
  }, [entries, search, bookFilter, masteryFilter]);

  const updateMastery = async (id: string, mastery: MasteryStatus) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, mastery } : e)));
    const supabase = getSupabaseClient();
    await supabase.from('vocab_entries').update({ mastery }).eq('id', id);
  };

  const deleteEntry = async (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    const supabase = getSupabaseClient();
    await supabase.from('vocab_entries').delete().eq('id', id);
  };

  const activeCard = filtered[cardIndex] ?? filtered[0] ?? null;
  const safeCardIndex = activeCard ? filtered.indexOf(activeCard) : 0;

  return (
    <main className="mx-auto max-w-5xl px-5 pb-24 pt-10 sm:px-8 sm:pt-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-editorial text-3xl font-medium tracking-tight sm:text-4xl">
            Vocabulary
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--muted)' }}>
            {entries.length} {entries.length === 1 ? 'expression' : 'expressions'} saved from your readings.
          </p>
        </div>

        <div
          className="inline-flex rounded-full border p-1 self-start sm:self-auto"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('list');
              setCardIndex(0);
              setRevealed(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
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
              setCardIndex(0);
              setRevealed(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: mode === 'flashcards' ? 'var(--surface-subtle)' : 'transparent',
              color: mode === 'flashcards' ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            <Layers className="h-3.5 w-3.5" />
            Flashcards
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--muted)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCardIndex(0);
              setRevealed(false);
            }}
            placeholder="Search words, translations, or excerpts…"
            className="w-full rounded-full border py-2 pl-10 pr-4 text-sm outline-none focus:ring-1"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink)',
            }}
          />
        </div>

        <select
          value={bookFilter}
          onChange={(e) => {
            setBookFilter(e.target.value);
            setCardIndex(0);
            setRevealed(false);
          }}
          className="rounded-full border px-4 py-2 text-sm outline-none cursor-pointer"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
            color: 'var(--ink)',
          }}
        >
          <option value="all">All books</option>
          {books.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>

        <select
          value={masteryFilter}
          onChange={(e) => {
            setMasteryFilter(e.target.value as 'all' | MasteryStatus);
            setCardIndex(0);
            setRevealed(false);
          }}
          className="rounded-full border px-4 py-2 text-sm outline-none cursor-pointer"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--surface)',
            color: 'var(--ink)',
          }}
        >
          <option value="all">All stages</option>
          <option value="learning">Learning</option>
          <option value="reviewing">Reviewing</option>
          <option value="mastered">Mastered</option>
        </select>
      </div>

      {loading ? (
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-2xl border"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="mt-12 rounded-2xl border border-dashed px-6 py-16 text-center"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
        >
          <p className="font-editorial text-xl font-medium">
            {entries.length === 0 ? 'Your vocabulary notebook is empty' : 'No matching entries'}
          </p>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--muted)' }}>
            {entries.length === 0
              ? 'Open a book in your library and click any word or phrase to save it here.'
              : 'Try adjusting your search or filters.'}
          </p>
          {entries.length === 0 && (
            <Link
              href="/"
              className="mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <BookOpen className="h-4 w-4" />
              Go to library
            </Link>
          )}
        </div>
      ) : mode === 'list' ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {filtered.map((entry) => (
            <article
              key={entry.id}
              className="flex flex-col rounded-2xl border p-5"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-editorial text-xl font-medium leading-tight">
                      {entry.term}
                    </h2>
                    <button
                      type="button"
                      onClick={() => speakEnglish(entry.term)}
                      aria-label={`Pronounce ${entry.term}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                      style={{
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--ink)',
                      }}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {(entry.phonetic || entry.part_of_speech) && (
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
                      {[entry.phonetic, entry.part_of_speech].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void deleteEntry(entry.id)}
                  aria-label={`Delete ${entry.term}`}
                  className="rounded-full p-1.5 opacity-60 transition-opacity hover:opacity-100 cursor-pointer"
                  style={{ color: 'var(--muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-3 text-base font-medium" style={{ color: 'var(--accent)' }}>
                {entry.translation_pt}
              </p>

              {entry.definition_en && (
                <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {entry.definition_en}
                </p>
              )}

              {entry.context_sentence && (
                <blockquote
                  className="mt-3.5 border-l-2 pl-3 font-editorial text-sm italic leading-relaxed"
                  style={{ borderColor: 'var(--border)', color: 'var(--ink)' }}
                >
                  “{highlightTerm(entry.context_sentence, entry.term)}”
                </blockquote>
              )}

              <div
                className="mt-auto flex items-center justify-between gap-2 border-t pt-3.5 text-xs"
                style={{ borderColor: 'var(--border)', marginTop: '16px' }}
              >
                {entry.book_id ? (
                  <Link
                    href={`/read/${entry.book_id}?chapter=${entry.chapter_index}`}
                    className="truncate hover:underline"
                    style={{ color: 'var(--muted)' }}
                  >
                    {entry.book_title || 'Book'}
                    {entry.chapter_title ? ` · ${entry.chapter_title}` : ''}
                  </Link>
                ) : (
                  <span className="truncate" style={{ color: 'var(--muted)' }}>
                    {entry.book_title || 'Saved'}
                  </span>
                )}

                <select
                  value={entry.mastery}
                  onChange={(e) =>
                    void updateMastery(entry.id, e.target.value as MasteryStatus)
                  }
                  className="rounded-full border px-2.5 py-1 text-[11px] font-medium outline-none cursor-pointer"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor:
                      entry.mastery === 'mastered'
                        ? 'var(--accent-soft)'
                        : 'var(--surface-subtle)',
                    color:
                      entry.mastery === 'mastered' ? 'var(--accent)' : 'var(--ink)',
                  }}
                >
                  {(['learning', 'reviewing', 'mastered'] as MasteryStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {MASTERY_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
            </article>
          ))}
        </div>
      ) : activeCard ? (
        <div className="mx-auto mt-10 max-w-xl">
          <div className="mb-3 flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
            <span>
              Card {safeCardIndex + 1} of {filtered.length}
            </span>
            <span>{MASTERY_LABELS[activeCard.mastery]}</span>
          </div>

          <div
            onClick={() => setRevealed((r) => !r)}
            className="flex min-h-[300px] flex-col items-center justify-center rounded-3xl border p-8 text-center transition-all cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--surface)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <h2 className="font-editorial text-3xl font-medium sm:text-4xl">
                {activeCard.term}
              </h2>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakEnglish(activeCard.term);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full cursor-pointer"
                style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--ink)' }}
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
            {activeCard.phonetic && (
              <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                {activeCard.phonetic}
              </p>
            )}

            {revealed ? (
              <div className="mt-6 w-full border-t pt-6" style={{ borderColor: 'var(--border)' }}>
                <p className="text-xl font-medium" style={{ color: 'var(--accent)' }}>
                  {activeCard.translation_pt}
                </p>
                {activeCard.definition_en && (
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {activeCard.definition_en}
                  </p>
                )}
                {activeCard.context_sentence && (
                  <p className="mt-4 font-editorial text-sm italic leading-relaxed">
                    “{highlightTerm(activeCard.context_sentence, activeCard.term)}”
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-8 inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                <RotateCcw className="h-3.5 w-3.5" />
                Tap card to reveal translation
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {(['learning', 'reviewing', 'mastered'] as MasteryStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  void updateMastery(activeCard.id, status);
                  setRevealed(false);
                  setCardIndex((i) => (i + 1) % filtered.length);
                }}
                className="rounded-full border px-4 py-2 text-xs font-medium transition-opacity hover:opacity-80 cursor-pointer"
                style={{
                  borderColor:
                    activeCard.mastery === status ? 'var(--accent)' : 'var(--border)',
                  backgroundColor:
                    activeCard.mastery === status ? 'var(--accent-soft)' : 'var(--surface)',
                  color: activeCard.mastery === status ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                Mark as {MASTERY_LABELS[status]}
              </button>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                setCardIndex((i) => (i - 1 + filtered.length) % filtered.length);
              }}
              className="inline-flex items-center gap-1 rounded-full border px-4 py-2 text-sm cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </button>
            <button
              type="button"
              onClick={() => {
                setRevealed(false);
                setCardIndex((i) => (i + 1) % filtered.length);
              }}
              className="inline-flex items-center gap-1 rounded-full border px-4 py-2 text-sm cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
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
