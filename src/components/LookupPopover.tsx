'use client';

import { useEffect, useState } from 'react';
import { Volume2, Bookmark, BookmarkCheck, X, Loader2, Sparkles } from 'lucide-react';
import { speakEnglish, type SelectedLookup } from '@/lib/selection';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import type {
  BookLanguage,
  ContextExplanationResult,
  TranslationResult,
} from '@/types/reader';

interface LookupPopoverProps {
  lookup: SelectedLookup;
  bookId: string;
  bookTitle: string;
  bookLanguage: BookLanguage;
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
  bookLanguage,
  chapterIndex,
  chapterTitle,
  onClose,
  onSaved,
  alreadySaved = false,
}: LookupPopoverProps) {
  const { user, accessToken } = useUserSession();
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(alreadySaved);
  const [speaking, setSpeaking] = useState(false);
  const [fetchedFor, setFetchedFor] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<ContextExplanationResult | null>(null);
  const [explaining, setExplaining] = useState(false);

  const isReverse = bookLanguage === 'pt';
  const targetLang: BookLanguage = isReverse ? 'en' : 'pt';
  const requestKey = `${bookLanguage}:${lookup.text}`;

  useEffect(() => {
    let active = true;

    const fetchTranslation = async () => {
      if (!accessToken) {
        if (active) {
          setError('Please sign in again to translate.');
          setLoading(false);
          setFetchedFor(requestKey);
        }
        return;
      }
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            text: lookup.text,
            sourceLang: bookLanguage,
            targetLang,
          }),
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
          setFetchedFor(requestKey);
        }
      }
    };

    void fetchTranslation();
    return () => {
      active = false;
    };
  }, [lookup.text, bookLanguage, targetLang, requestKey, accessToken]);

  const englishToSpeak = isReverse ? result?.translatedText ?? '' : lookup.text;

  const handlePronounce = () => {
    if (!englishToSpeak) return;
    setSpeaking(true);
    speakEnglish(englishToSpeak);
    setTimeout(() => setSpeaking(false), 900);
  };

  const handleExplain = async () => {
    if (!result || !accessToken || explaining) return;
    setExplaining(true);
    try {
      const res = await fetch('/api/explain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          term: result.term,
          context: lookup.contextSentence,
          bookLanguage,
          translation: result.translatedText ?? result.translationPt,
        }),
      });
      if (!res.ok) throw new Error('Explain unavailable');
      const data = (await res.json()) as ContextExplanationResult;
      setExplanation(data);
    } catch {
      setExplanation({
        available: false,
        provider: 'fallback',
        explanation: 'Could not load contextual explanation right now.',
        example: null,
      });
    } finally {
      setExplaining(false);
    }
  };

  const handleSave = async () => {
    if (!result || saving || !user) return;
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      const translatedText = result.translatedText ?? result.translationPt;
      const direction = isReverse ? 'pt-en' : 'en-pt';

      const { data: existing } = await supabase
        .from('vocab_entries')
        .select('id')
        .eq('user_id', user.id)
        .eq('normalized_term', result.normalizedTerm)
        .eq('book_id', bookId)
        .maybeSingle();

      const isPhraseEntry = result.isPhrase || /\s/.test(result.term.trim());
      const entryKind = isPhraseEntry ? 'phrase' : 'word';

      if (existing) {
        const { error: updateErr } = await supabase
          .from('vocab_entries')
          .update({
            term: result.term,
            is_phrase: isPhraseEntry,
            entry_kind: entryKind,
            direction,
            translation_pt: translatedText,
            definition_en: result.definitionEn,
            phonetic: result.phonetic,
            part_of_speech: result.partOfSpeech,
            context_sentence: lookup.contextSentence,
            chapter_title: chapterTitle,
            chapter_index: chapterIndex,
          })
          .eq('id', existing.id)
          .eq('user_id', user.id);
        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase.from('vocab_entries').insert({
          user_id: user.id,
          book_id: bookId,
          book_title: bookTitle,
          chapter_title: chapterTitle,
          chapter_index: chapterIndex,
          term: result.term,
          normalized_term: result.normalizedTerm,
          is_phrase: isPhraseEntry,
          entry_kind: entryKind,
          direction,
          translation_pt: translatedText,
          definition_en: result.definitionEn,
          phonetic: result.phonetic,
          part_of_speech: result.partOfSpeech,
          context_sentence: lookup.contextSentence,
          mastery: 'learning',
          interval_days: 0,
          next_review_at: new Date().toISOString(),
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

  const isLoading = loading || fetchedFor !== requestKey;

  const popoverWidth = 370;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const isDesktop = vw >= 640;
  const placeAbove = lookup.rect.bottom + 310 > vh && lookup.rect.top > 280;

  const desktopLeft = Math.max(
    16,
    Math.min(lookup.rect.left + lookup.rect.width / 2 - popoverWidth / 2, vw - popoverWidth - 16)
  );
  const desktopTop = placeAbove
    ? Math.max(16, lookup.rect.top - 12)
    : Math.min(vh - 20, lookup.rect.bottom + 12);

  const showDefinitionSection = result
    ? isReverse
      ? !/\s/.test((result.translatedText ?? '').trim())
      : !result.isPhrase
    : false;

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
        className={`fixed z-50 w-full bottom-0 left-0 right-0 max-h-[82svh] overflow-y-auto rounded-t-3xl border p-6 sm:w-[370px] sm:max-h-[calc(100svh-88px)] sm:bottom-auto sm:right-auto sm:rounded-2xl sm:p-5 ${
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
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full sm:hidden"
          style={{ backgroundColor: 'var(--border-strong)' }}
        />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex items-center gap-1.5">
              <span
                className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink-soft)',
                }}
              >
                {isReverse ? 'PT → EN' : 'EN → PT'}
              </span>
              {lookup.isPhrase && (
                <span
                  className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  Expression
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-editorial text-[22px] font-medium leading-tight tracking-[-0.015em] break-words">
                {lookup.text}
              </h3>
              <button
                type="button"
                onClick={handlePronounce}
                disabled={!englishToSpeak}
                aria-label={
                  isReverse
                    ? englishToSpeak
                      ? `Pronounce English translation ${englishToSpeak}`
                      : 'Loading English pronunciation'
                    : `Pronounce ${lookup.text} in English`
                }
                title={
                  isReverse
                    ? 'Pronounce English translation'
                    : 'Pronounce (English)'
                }
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer disabled:opacity-40 ${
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
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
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
                    className="text-xs font-medium"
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
            aria-label="Close lookup popover"
            className="rounded-full p-1.5 transition-colors hover:opacity-75 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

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
                  {isReverse ? 'English' : 'Português'}
                </p>
                <p
                  className="mt-1 text-[18px] font-medium not-italic leading-snug tracking-[-0.01em]"
                  style={{ color: 'var(--accent)' }}
                >
                  {result.translatedText ?? result.translationPt}
                </p>
              </div>

              {showDefinitionSection && (
                <div
                  className="border-t pt-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <p
                    className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                    style={{ color: 'var(--muted)' }}
                  >
                    English Definition
                  </p>
                  {result.definitionEn ? (
                    <p
                      className="mt-1 text-[14px] not-italic leading-relaxed"
                      style={{ color: 'var(--ink-soft)' }}
                    >
                      {result.definitionEn}
                    </p>
                  ) : (
                    <p
                      className="mt-1 text-xs not-italic"
                      style={{ color: 'var(--muted)' }}
                    >
                      No English dictionary entry for this form.
                    </p>
                  )}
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
                    className="line-clamp-2 text-[12.5px] not-italic leading-relaxed"
                    style={{ color: 'var(--ink-soft)' }}
                  >
                    “{lookup.contextSentence}”
                  </p>
                </div>
              )}

              {/* Contextual AI Explanation */}
              {explanation ? (
                <div
                  className="rounded-xl border px-3 py-2.5 space-y-1.5"
                  style={{
                    borderColor: explanation.available
                      ? 'color-mix(in srgb, var(--accent) 35%, var(--border))'
                      : 'var(--border)',
                    backgroundColor: explanation.available
                      ? 'var(--accent-soft)'
                      : 'var(--surface-subtle)',
                  }}
                >
                  <p
                    className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]"
                    style={{ color: explanation.available ? 'var(--accent)' : 'var(--muted)' }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>
                      {explanation.available ? 'In context' : 'Context note'}
                    </span>
                  </p>
                  <p
                    className="text-[12.5px] not-italic leading-relaxed"
                    style={{ color: 'var(--ink)' }}
                  >
                    {explanation.explanation}
                  </p>
                  {explanation.example && (
                    <p
                      className="border-t pt-1.5 text-[12px] not-italic leading-snug"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--accent) 20%, var(--border))',
                        color: 'var(--ink-soft)',
                      }}
                    >
                      Ex: {explanation.example}
                    </p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleExplain()}
                  disabled={explaining}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-medium transition-colors hover:border-[var(--accent)] disabled:opacity-60 cursor-pointer"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--ink-soft)',
                  }}
                >
                  {explaining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  )}
                  <span>{explaining ? 'Explaining…' : 'Explain in context'}</span>
                </button>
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
                  <span>
                    {saved
                      ? 'Saved to notebook'
                      : result.isPhrase
                      ? 'Save expression'
                      : 'Save to notebook'}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
