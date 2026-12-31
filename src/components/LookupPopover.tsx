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

interface DictEntry {
  phonetic?: string;
  phonetics?: Array<{ text?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{ definition?: string; example?: string }>;
  }>;
}

async function fetchClientEnglishDictionary(word: string): Promise<{
  definitionEn: string | null;
  phonetic: string | null;
  partOfSpeech: string | null;
} | null> {
  try {
    const clean = word.replace(/[’']/g, "'").toLowerCase();
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`
    );
    if (!res.ok) return null;
    const entries = (await res.json()) as DictEntry[];
    const first = Array.isArray(entries) ? entries[0] : undefined;
    if (!first) return null;

    const phonetic =
      first.phonetic ??
      first.phonetics?.find((p) => p.text && p.text.trim())?.text ??
      null;
    const meaning = first.meanings?.[0];
    const partOfSpeech = meaning?.partOfSpeech ?? null;
    const definitionEn = meaning?.definitions?.[0]?.definition ?? null;

    if (!definitionEn && !phonetic) return null;
    return { definitionEn, phonetic, partOfSpeech };
  } catch {
    return null;
  }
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
  const [speaking, setSpeaking] = useState(false);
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

        let enriched: TranslationResult = data;

        // Client-side CORS fallback for English definitions when serverless host skips/times out
        if (!data.isPhrase && (!data.definitionEn || !data.phonetic)) {
          const dict = await fetchClientEnglishDictionary(data.term);
          if (dict) {
            enriched = {
              ...data,
              definitionEn: data.definitionEn ?? dict.definitionEn,
              phonetic: data.phonetic ?? dict.phonetic,
              partOfSpeech: data.partOfSpeech ?? dict.partOfSpeech,
            };
          }
        }

        if (active) {
          setResult(enriched);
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

  const handlePronounce = () => {
    setSpeaking(true);
    speakEnglish(lookup.text);
    setTimeout(() => setSpeaking(false), 900);
  };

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

  const isLoading = loading || fetchedFor !== lookup.text;

  // Desktop floating anchor positioning
  const popoverWidth = 360;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const isDesktop = vw >= 640;
  const placeAbove = lookup.rect.bottom + 300 > vh && lookup.rect.top > 280;

  const desktopLeft = Math.max(
    16,
    Math.min(lookup.rect.left + lookup.rect.width / 2 - popoverWidth / 2, vw - popoverWidth - 16)
  );
  const desktopTop = placeAbove
    ? Math.max(16, lookup.rect.top - 12)
    : Math.min(vh - 20, lookup.rect.bottom + 12);

  return (
    <>
      <div
        className="fixed inset-0 z-40 backdrop-blur-[2px] sm:hidden"
        style={{ backgroundColor: 'rgba(18, 18, 17, 0.35)' }}
        onClick={onClose}
      />

      <div
        data-lookup-popover="true"
        role="dialog"
        aria-label={`Lookup ${lookup.text}`}
        className={`fixed z-50 w-full bottom-0 left-0 right-0 rounded-t-3xl border p-6 sm:w-[360px] sm:bottom-auto sm:right-auto sm:rounded-2xl sm:p-5 ${
          isDesktop && placeAbove ? 'animate-popover-in-above' : 'animate-popover-in'
        }`}
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
          ...(isDesktop
            ? {
                left: `${desktopLeft}px`,
                top: `${desktopTop}px`,
                transform: placeAbove ? 'translateY(-100%)' : 'none',
              }
            : {}),
        }}
      >
        {/* Mobile grab handle */}
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full sm:hidden"
          style={{ backgroundColor: 'var(--border-strong)' }}
        />

        {/* Term header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="font-editorial text-[24px] font-medium leading-tight tracking-[-0.015em] break-words">
                {lookup.text}
              </h3>
              <button
                type="button"
                onClick={handlePronounce}
                aria-label="Pronounce in English"
                title="Pronounce (English)"
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer ${
                  speaking ? 'scale-105' : 'hover:opacity-80'
                }`}
                style={{
                  borderColor: speaking ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: speaking ? 'var(--accent-soft)' : 'var(--bg)',
                  color: speaking ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                <Volume2 className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
            </div>

            {(result?.phonetic || result?.partOfSpeech) && (
              <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                {result.phonetic && (
                  <span
                    className="rounded-md px-1.5 py-0.5 font-mono text-[11px]"
                    style={{
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--ink-soft)',
                    }}
                  >
                    {result.phonetic}
                  </span>
                )}
                {result.partOfSpeech && (
                  <span
                    className="font-editorial text-xs italic"
                    style={{ color: 'var(--muted)' }}
                  >
                    {result.partOfSpeech}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 transition-colors hover:opacity-75 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-4 min-h-[60px]">
          {isLoading ? (
            <div className="space-y-3 py-1 animate-pulse">
              <div
                className="h-6 w-2/3 rounded-md"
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
            <div className="space-y-3.5">
              <div>
                <p
                  className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Português
                </p>
                <p
                  className="mt-1 text-[19px] font-medium leading-snug tracking-[-0.01em]"
                  style={{ color: 'var(--accent)' }}
                >
                  {result.translationPt}
                </p>
              </div>

              {result.definitionEn && (
                <div
                  className="border-t pt-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <p
                    className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                    style={{ color: 'var(--muted)' }}
                  >
                    Definition
                  </p>
                  <p
                    className="mt-1 font-editorial text-[15px] leading-relaxed"
                    style={{ color: 'var(--ink-soft)' }}
                  >
                    {result.definitionEn}
                  </p>
                </div>
              )}

              {lookup.contextSentence && (
                <div
                  className="rounded-xl border px-3 py-2.5"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--bg)',
                  }}
                >
                  <p
                    className="line-clamp-2 font-editorial text-[12.5px] italic leading-relaxed"
                    style={{ color: 'var(--muted)' }}
                  >
                    “{lookup.contextSentence}”
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                  {result.cached ? 'Instant cache' : 'Live lookup'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: saved ? 'var(--accent-soft)' : 'var(--ink)',
                    color: saved ? 'var(--accent)' : 'var(--bg)',
                  }}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : saved ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  <span>{saved ? 'Saved to notebook' : 'Save to notebook'}</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
