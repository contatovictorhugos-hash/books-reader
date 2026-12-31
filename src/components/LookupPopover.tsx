'use client';

import { useEffect, useState } from 'react';
import { Volume2, Bookmark, BookmarkCheck, X, Loader2 } from 'lucide-react';
import { speakEnglish, type SelectedLookup } from '@/lib/selection';
import { getSupabaseClient } from '@/lib/supabase';
import type { TranslationResult } from '@/types/reader';

interface LookupPopoverProps {
  lookup: SelectedLookup;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  chapterTitle: string;
  onClose: () => void;
  onSaved: (normalizedTerm: string) => void;
  alreadySaved?: boolean;
}

export function LookupPopover({
  lookup,
  bookId,
  bookTitle,
  chapterIndex,
  chapterTitle,
  onClose,
  onSaved,
  alreadySaved = false,
}: LookupPopoverProps) {
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(alreadySaved);
  const [fetchedFor, setFetchedFor] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const fetchTranslation = async () => {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: lookup.text }),
        });

        const data = (await res.json()) as TranslationResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? 'Could not translate selection.');
        }

        if (active) {
          setResult(data);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setResult(null);
          setError(err instanceof Error ? err.message : 'Translation failed.');
        }
      } finally {
        if (active) {
          setLoading(false);
          setFetchedFor(lookup.text);
        }
      }
    };

    void fetchTranslation();
    return () => {
      active = false;
    };
  }, [lookup.text]);

  const isLoading = loading || fetchedFor !== lookup.text;

  const handleSave = async () => {
    if (!result || saving) return;
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { data: existing } = await supabase
        .from('vocab_entries')
        .select('id')
        .eq('normalized_term', result.normalizedTerm)
        .eq('book_id', bookId)
        .maybeSingle();

      if (existing) {
        const { error: updateErr } = await supabase
          .from('vocab_entries')
          .update({
            term: result.term,
            translation_pt: result.translationPt,
            definition_en: result.definitionEn,
            phonetic: result.phonetic,
            part_of_speech: result.partOfSpeech,
            context_sentence: lookup.contextSentence,
            chapter_title: chapterTitle,
            chapter_index: chapterIndex,
          })
          .eq('id', existing.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from('vocab_entries').insert({
          book_id: bookId,
          book_title: bookTitle,
          chapter_title: chapterTitle,
          chapter_index: chapterIndex,
          term: result.term,
          normalized_term: result.normalizedTerm,
          is_phrase: result.isPhrase,
          translation_pt: result.translationPt,
          definition_en: result.definitionEn,
          phonetic: result.phonetic,
          part_of_speech: result.partOfSpeech,
          context_sentence: lookup.contextSentence,
          mastery: 'learning',
        });
        if (insertErr) throw insertErr;
      }

      setSaved(true);
      onSaved(result.normalizedTerm);
    } catch {
      setError('Could not save to vocabulary notebook.');
    } finally {
      setSaving(false);
    }
  };

  // Compute desktop floating position anchored near selection rect
  const popoverWidth = 340;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const placeAbove = lookup.rect.bottom + 260 > vh && lookup.rect.top > 260;

  const desktopLeft = Math.max(
    16,
    Math.min(lookup.rect.left + lookup.rect.width / 2 - popoverWidth / 2, vw - popoverWidth - 16)
  );
  const desktopTop = placeAbove
    ? Math.max(16, lookup.rect.top - 12)
    : Math.min(vh - 20, lookup.rect.bottom + 10);

  return (
    <>
      {/* Subtle backdrop for mobile */}
      <div
        className="fixed inset-0 z-40 sm:hidden"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.28)' }}
        onClick={onClose}
      />

      <div
        data-lookup-popover="true"
        role="dialog"
        aria-label={`Lookup ${lookup.text}`}
        className="fixed z-50 w-full bottom-0 left-0 right-0 rounded-t-2xl border p-5 sm:w-[340px] sm:bottom-auto sm:right-auto sm:rounded-2xl"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
          ...(vw >= 640
            ? {
                left: `${desktopLeft}px`,
                top: `${desktopTop}px`,
                transform: placeAbove ? 'translateY(-100%)' : 'none',
              }
            : {}),
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-editorial text-xl font-medium leading-tight break-words">
                {lookup.text}
              </h3>
              <button
                type="button"
                onClick={() => speakEnglish(lookup.text)}
                aria-label="Pronounce in English"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                }}
                title="Pronounce (English)"
              >
                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
            </div>
            {(result?.phonetic || result?.partOfSpeech) && (
              <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
                {[result.phonetic, result.partOfSpeech].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 transition-colors hover:opacity-70 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 min-h-[56px]">
          {isLoading ? (
            <div className="space-y-2.5 animate-pulse">
              <div
                className="h-5 w-2/3 rounded"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              />
              <div
                className="h-3.5 w-full rounded"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              />
              <div
                className="h-3.5 w-4/5 rounded"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              />
            </div>
          ) : error ? (
            <p className="text-sm" style={{ color: 'var(--accent)' }}>
              {error}
            </p>
          ) : result ? (
            <div className="space-y-3">
              <div>
                <p
                  className="text-[10px] font-medium uppercase tracking-widest"
                  style={{ color: 'var(--muted)' }}
                >
                  Português
                </p>
                <p className="mt-0.5 text-base font-medium leading-snug">
                  {result.translationPt}
                </p>
              </div>

              {result.definitionEn && (
                <div
                  className="border-t pt-2.5"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <p
                    className="text-[10px] font-medium uppercase tracking-widest"
                    style={{ color: 'var(--muted)' }}
                  >
                    English Definition
                  </p>
                  <p
                    className="mt-0.5 text-sm leading-relaxed"
                    style={{ color: 'var(--muted)' }}
                  >
                    {result.definitionEn}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                  {result.cached ? 'Cached' : 'Live lookup'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: saved ? 'var(--accent-soft)' : 'var(--accent)',
                    color: saved ? 'var(--accent)' : '#FFFFFF',
                  }}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : saved ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  <span>{saved ? 'Saved' : 'Save word'}</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
