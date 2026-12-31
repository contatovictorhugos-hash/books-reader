'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Keyboard,
  ListChecks,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import { speakEnglish } from '@/lib/selection';
import {
  getEnglishDisplayTerm,
  getPortugueseDisplayTerm,
  isDueForReview,
} from '@/lib/srs';
import type { MasteryStatus, VocabEntry } from '@/types/reader';

const FALLBACK_WORD_DISTRACTORS = [
  'ephemeral',
  'reluctant',
  'luminous',
  'solitude',
  'whispered',
  'threshold',
  'resilient',
  'faintly',
  'melancholy',
  'beckoned',
  'unwavering',
  'linger',
];

const FALLBACK_PHRASE_DISTRACTORS = [
  'give up',
  'set out',
  'run into',
  'break down',
  'carry on',
  'turn out',
  'hold back',
  'look forward to',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deterministicShuffle(items: string[], seedStr: string): string[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function findMatchTarget(entry: VocabEntry): string | null {
  const sentence = entry.context_sentence ?? '';
  if (!sentence.trim()) return null;

  const candidates = [entry.term, getEnglishDisplayTerm(entry)]
    .map((c) => c.trim())
    .filter((c) => c.length >= 2);

  for (const candidate of candidates) {
    const regex = new RegExp(`\\b${escapeRegExp(candidate)}\\b`, 'i');
    if (regex.test(sentence)) return candidate;
  }
  return null;
}

function buildClozeParts(sentence: string, target: string): [string, string] {
  const regex = new RegExp(`\\b${escapeRegExp(target)}\\b`, 'i');
  const match = sentence.match(regex);
  if (!match || match.index === undefined) return [sentence, ''];
  const start = match.index;
  const end = start + match[0].length;
  return [sentence.slice(0, start), sentence.slice(end)];
}

export function ContextQuiz({
  entries,
  allEntries,
  onGrade,
}: {
  entries: VocabEntry[];
  allEntries: VocabEntry[];
  onGrade: (entry: VocabEntry, mastery: MasteryStatus) => Promise<void>;
}) {
  const [inputMode, setInputMode] = useState<'choice' | 'type'>('choice');
  const [queueIndex, setQueueIndex] = useState(0);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [submittedAnswer, setSubmittedAnswer] = useState<string | null>(null);
  const [sessionStats, setSessionStats] = useState({ correct: 0, answered: 0 });
  const [roundSeed, setRoundSeed] = useState(0);

  // Build quiz queue prioritizing Learning/Reviewing and due entries
  const quizItems = useMemo(() => {
    const now = new Date();
    const withContext = entries
      .map((entry) => {
        const matchTarget = findMatchTarget(entry);
        return matchTarget ? { entry, matchTarget } : null;
      })
      .filter(
        (x): x is { entry: VocabEntry; matchTarget: string } => x !== null
      );

    return withContext.sort((a, b) => {
      const priority = (e: VocabEntry) => {
        const dueScore = isDueForReview(e, now) ? 0 : 1;
        const masteryScore =
          e.mastery === 'learning' ? 0 : e.mastery === 'reviewing' ? 1 : 2;
        return masteryScore * 2 + dueScore;
      };
      return priority(a.entry) - priority(b.entry);
    });
  }, [entries]);

  const safeIndex = quizItems.length > 0 ? queueIndex % quizItems.length : 0;
  const current = quizItems[safeIndex] ?? null;

  const options = useMemo(() => {
    if (!current) return [];
    const correct = current.matchTarget;
    const correctLower = correct.toLowerCase();
    const isPhrase =
      current.entry.entry_kind === 'phrase' ||
      current.entry.is_phrase ||
      /\s/.test(correct);

    const sameKindPool = allEntries
      .filter((e) => {
        if (e.id === current.entry.id) return false;
        const eIsPhrase = e.entry_kind === 'phrase' || e.is_phrase;
        return eIsPhrase === isPhrase;
      })
      .map((e) => (current.entry.direction === 'pt-en' ? e.term : getEnglishDisplayTerm(e)));

    const otherPool = allEntries
      .filter((e) => e.id !== current.entry.id)
      .map((e) => (current.entry.direction === 'pt-en' ? e.term : getEnglishDisplayTerm(e)));

    const fallbacks = isPhrase
      ? FALLBACK_PHRASE_DISTRACTORS
      : FALLBACK_WORD_DISTRACTORS;

    const distractors: string[] = [];
    const seen = new Set<string>([correctLower]);

    for (const candidate of [...sameKindPool, ...otherPool, ...fallbacks]) {
      const clean = candidate.trim();
      const lower = clean.toLowerCase();
      if (!clean || seen.has(lower)) continue;
      seen.add(lower);
      distractors.push(clean);
      if (distractors.length >= 3) break;
    }

    return deterministicShuffle(
      [correct, ...distractors],
      `${current.entry.id}:${roundSeed}`
    );
  }, [current, allEntries, roundSeed]);

  const isCorrect =
    submittedAnswer !== null && current !== null
      ? submittedAnswer.trim().toLowerCase() === current.matchTarget.toLowerCase()
      : false;

  const submitAnswer = useCallback(
    async (answer: string) => {
      if (!current || submittedAnswer !== null) return;
      const trimmed = answer.trim();
      if (!trimmed) return;

      setSubmittedAnswer(trimmed);
      const right = trimmed.toLowerCase() === current.matchTarget.toLowerCase();

      setSessionStats((prev) => ({
        correct: prev.correct + (right ? 1 : 0),
        answered: prev.answered + 1,
      }));

      const nextMastery: MasteryStatus = right
        ? current.entry.mastery === 'learning'
          ? 'reviewing'
          : 'mastered'
        : 'learning';

      await onGrade(current.entry, nextMastery);
    },
    [current, submittedAnswer, onGrade]
  );

  const handleNext = useCallback(() => {
    setSubmittedAnswer(null);
    setTypedAnswer('');
    setQueueIndex((i) => i + 1);
    setRoundSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && ['INPUT', 'TEXTAREA'].includes(target.tagName);

      if (submittedAnswer !== null && e.key === 'Enter') {
        e.preventDefault();
        handleNext();
        return;
      }

      if (isTyping || submittedAnswer !== null || inputMode !== 'choice') return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const picked = options[Number(e.key) - 1];
        if (picked) {
          e.preventDefault();
          void submitAnswer(picked);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, submittedAnswer, inputMode, options, submitAnswer, handleNext]);

  if (!current) {
    return (
      <div className="editorial-card mx-auto mt-10 max-w-xl rounded-3xl px-6 py-14 text-center">
        <p className="font-editorial text-3xl font-medium">
          No context sentences ready yet
        </p>
        <p
          className="mx-auto mt-2 max-w-sm text-sm leading-relaxed"
          style={{ color: 'var(--muted)' }}
        >
          Save words or phrases directly inside a book so we can quiz you using their original literary sentences.
        </p>
      </div>
    );
  }

  const [beforeBlank, afterBlank] = buildClozeParts(
    current.entry.context_sentence,
    current.matchTarget
  );
  const hint =
    current.entry.direction === 'pt-en'
      ? `English equivalent: ${current.entry.translation_pt}`
      : getPortugueseDisplayTerm(current.entry);
  const speakSentenceText =
    current.entry.direction === 'pt-en'
      ? getEnglishDisplayTerm(current.entry)
      : current.entry.context_sentence;

  return (
    <div className="mx-auto mt-10 max-w-2xl">
      {/* Quiz controls bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
          <span className="uppercase tracking-[0.16em]">
            Question {safeIndex + 1} of {quizItems.length}
          </span>
          {sessionStats.answered > 0 && (
            <span
              className="rounded-full px-2.5 py-0.5 font-medium"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              {sessionStats.correct}/{sessionStats.answered} right
            </span>
          )}
        </div>

        <div
          className="inline-flex rounded-full border p-0.5"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
          role="group"
          aria-label="Quiz input mode"
        >
          <button
            type="button"
            onClick={() => setInputMode('choice')}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
            style={{
              backgroundColor:
                inputMode === 'choice' ? 'var(--surface-subtle)' : 'transparent',
              color: inputMode === 'choice' ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>Choices</span>
          </button>
          <button
            type="button"
            onClick={() => setInputMode('type')}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer"
            style={{
              backgroundColor:
                inputMode === 'type' ? 'var(--surface-subtle)' : 'transparent',
              color: inputMode === 'type' ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span>Type</span>
          </button>
        </div>
      </div>

      {/* Main Cloze card */}
      <div
        className="rounded-3xl border p-6 sm:p-9"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                color: 'var(--ink-soft)',
              }}
            >
              {current.entry.entry_kind === 'phrase' || current.entry.is_phrase
                ? 'Phrase / Phrasal Verb'
                : 'Word'}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
              {current.entry.book_title}
            </span>
          </div>

          <span className="text-[11px] font-medium capitalize" style={{ color: 'var(--muted)' }}>
            {current.entry.mastery}
          </span>
        </div>

        {/* Sentence with blank */}
        <p className="font-editorial text-xl leading-[1.6] sm:text-2xl">
          “{beforeBlank}
          <span
            className="mx-1 inline-block min-w-[96px] border-b-2 px-2 text-center font-medium"
            style={{
              borderColor:
                submittedAnswer === null
                  ? 'var(--accent)'
                  : isCorrect
                  ? '#2F6B4B'
                  : 'var(--accent)',
              color:
                submittedAnswer === null
                  ? 'var(--accent)'
                  : isCorrect
                  ? '#2F6B4B'
                  : 'var(--accent)',
            }}
          >
            {submittedAnswer === null ? '____' : current.matchTarget}
          </span>
          {afterBlank}”
        </p>

        {/* PT-BR hint (never italic) */}
        <div
          className="mt-5 rounded-2xl border px-4 py-3"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--bg)',
          }}
        >
          <p
            className="text-[10px] font-semibold uppercase tracking-[0.16em]"
            style={{ color: 'var(--muted)' }}
          >
            {current.entry.direction === 'pt-en' ? 'Meaning Hint' : 'Português Hint'}
          </p>
          <p
            className="mt-1 text-[16px] font-medium not-italic"
            style={{ color: 'var(--accent)' }}
          >
            {hint}
          </p>
          {current.entry.definition_en && submittedAnswer !== null && (
            <p
              className="mt-1.5 text-xs not-italic leading-relaxed"
              style={{ color: 'var(--ink-soft)' }}
            >
              {current.entry.definition_en}
            </p>
          )}
        </div>

        {/* Answer interaction */}
        <div className="mt-6">
          {inputMode === 'choice' ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {options.map((opt, idx) => {
                const isPicked =
                  submittedAnswer?.toLowerCase() === opt.toLowerCase();
                const isRightOption =
                  opt.toLowerCase() === current.matchTarget.toLowerCase();
                const showFeedback = submittedAnswer !== null;

                let borderColor = 'var(--border-strong)';
                let bg = 'var(--bg)';
                let color = 'var(--ink)';

                if (showFeedback) {
                  if (isRightOption) {
                    borderColor = '#2F6B4B';
                    bg = 'rgba(47, 107, 75, 0.12)';
                    color = '#1F4B34';
                  } else if (isPicked && !isRightOption) {
                    borderColor = 'var(--accent)';
                    bg = 'var(--accent-soft)';
                    color = 'var(--accent)';
                  } else {
                    bg = 'var(--surface)';
                    color = 'var(--muted)';
                  }
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={showFeedback}
                    onClick={() => void submitAnswer(opt)}
                    className="flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-all hover:border-[var(--accent)] disabled:cursor-default cursor-pointer"
                    style={{ borderColor, backgroundColor: bg, color }}
                  >
                    <span className="keycap shrink-0">{idx + 1}</span>
                    <span className="truncate">{opt}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAnswer(typedAnswer);
              }}
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={submittedAnswer !== null}
                placeholder="Type the missing word or phrase…"
                aria-label="Type the missing word or phrase"
                autoFocus
                className="flex-1 rounded-full border px-4 py-2.5 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--ink)',
                }}
              />
              {submittedAnswer === null && (
                <button
                  type="submit"
                  className="rounded-full px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer"
                  style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
                >
                  Check
                </button>
              )}
            </form>
          )}
        </div>

        {/* Immediate feedback & audio */}
        {submittedAnswer !== null && (
          <div
            className="animate-fade-up mt-6 flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between"
            style={{
              borderColor: isCorrect
                ? 'rgba(47, 107, 75, 0.35)'
                : 'color-mix(in srgb, var(--accent) 40%, var(--border))',
              backgroundColor: isCorrect
                ? 'rgba(47, 107, 75, 0.08)'
                : 'var(--accent-soft)',
            }}
          >
            <div className="flex items-start gap-2.5">
              {isCorrect ? (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: '#2F6B4B' }}
                />
              ) : (
                <XCircle
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: 'var(--accent)' }}
                />
              )}
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {isCorrect ? 'Correct — SRS interval increased' : `Answer: ${current.matchTarget}`}
                </p>
                <p className="text-xs not-italic" style={{ color: 'var(--ink-soft)' }}>
                  {isCorrect
                    ? 'Great recall inside its original sentence.'
                    : 'Moved back to Learning so it returns soon.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => speakEnglish(current.matchTarget)}
                aria-label={`Pronounce ${current.matchTarget}`}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--ink)',
                }}
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Word</span>
              </button>
              <button
                type="button"
                onClick={() => speakEnglish(speakSentenceText)}
                aria-label="Pronounce full sentence"
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--ink)',
                }}
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>Sentence</span>
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Next</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
