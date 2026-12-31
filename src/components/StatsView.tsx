'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, Flame, GraduationCap, Clock } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { ExportMenu } from '@/components/ExportMenu';
import { deriveReadingStatus } from '@/components/BookReviewModal';
import type { BookRecord, ReadingSessionRecord, VocabEntry } from '@/types/reader';

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDuration(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  if (rounded < 60) return `${rounded}m`;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function computeStreaks(activeDates: Set<string>): { current: number; longest: number } {
  if (activeDates.size === 0) return { current: 0, longest: 0 };

  // Current streak (counting backward from today, or yesterday if today not yet logged)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cursor = new Date(today);
  if (!activeDates.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let current = 0;
  while (activeDates.has(toLocalDateKey(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak
  const sorted = Array.from(activeDates).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00`);
    const curr = new Date(`${sorted[i]}T00:00:00`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    if (diffDays === 1) {
      run++;
      if (run > longest) longest = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  return { current, longest };
}

export function StatsView() {
  const { user } = useUserSession();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [entries, setEntries] = useState<VocabEntry[]>([]);
  const [sessions, setSessions] = useState<ReadingSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const supabase = getSupabaseClient();
        const [booksRes, vocabRes, sessionsRes] = await Promise.all([
          supabase
            .from('books')
            .select('*')
            .eq('user_id', user.id)
            .order('last_read_at', { ascending: false, nullsFirst: false }),
          supabase
            .from('vocab_entries')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('reading_sessions')
            .select('*')
            .eq('user_id', user.id)
            .order('activity_date', { ascending: false }),
        ]);
        if (!active) return;
        if (booksRes.data) setBooks(booksRes.data as BookRecord[]);
        if (vocabRes.data) setEntries(vocabRes.data as VocabEntry[]);
        if (sessionsRes.data) setSessions(sessionsRes.data as ReadingSessionRecord[]);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const metrics = useMemo(() => {
    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const dayTotals = new Map<string, { pages: number; chapters: number; minutes: number }>();
    for (const s of sessions) {
      const key = s.activity_date.slice(0, 10);
      const prev = dayTotals.get(key) ?? { pages: 0, chapters: 0, minutes: 0 };
      dayTotals.set(key, {
        pages: prev.pages + (s.pages_read ?? 0),
        chapters: prev.chapters + (s.chapters_read ?? 0),
        minutes: prev.minutes + (s.minutes_spent ?? 0),
      });
    }

    const activeDates = new Set<string>();
    for (const [date, agg] of dayTotals.entries()) {
      if (agg.pages > 0 || agg.chapters > 0 || agg.minutes > 0) {
        activeDates.add(date);
      }
    }

    const streaks = computeStreaks(activeDates);

    // Last 30 days heatmap
    const heatmap: Array<{ date: string; label: string; pages: number; minutes: number; level: number }> = [];
    let maxPages = 1;
    const rawDays: Array<{ date: string; label: string; pages: number; minutes: number }> = [];
    for (let offset = 29; offset >= 0; offset--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = toLocalDateKey(d);
      const agg = dayTotals.get(key) ?? { pages: 0, chapters: 0, minutes: 0 };
      if (agg.pages > maxPages) maxPages = agg.pages;
      rawDays.push({
        date: key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        pages: agg.pages,
        minutes: agg.minutes,
      });
    }
    for (const day of rawDays) {
      const score = day.pages > 0 ? day.pages : day.minutes > 0 ? 1 : 0;
      const ratio = score / maxPages;
      const level =
        score === 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.55 ? 2 : ratio < 0.85 ? 3 : 4;
      heatmap.push({ ...day, level });
    }

    let pagesThisMonth = 0;
    let chaptersThisMonth = 0;
    let minutesThisMonth = 0;
    let activeDaysThisMonth = 0;
    for (const [date, agg] of dayTotals.entries()) {
      if (date.startsWith(monthPrefix)) {
        pagesThisMonth += agg.pages;
        chaptersThisMonth += agg.chapters;
        minutesThisMonth += agg.minutes;
        if (agg.pages > 0 || agg.chapters > 0 || agg.minutes > 0) {
          activeDaysThisMonth++;
        }
      }
    }

    const finishedBooks = books.filter((b) => deriveReadingStatus(b) === 'finished').length;
    const readingBooks = books.filter((b) => deriveReadingStatus(b) === 'reading').length;

    const wordsThisMonth = entries.filter((e) =>
      (e.created_at ?? '').startsWith(monthPrefix)
    ).length;
    const masteredCount = entries.filter((e) => e.mastery === 'mastered').length;
    const phraseCount = entries.filter(
      (e) => e.entry_kind === 'phrase' || e.is_phrase
    ).length;
    const wordCount = entries.length - phraseCount;
    const masteryPct =
      entries.length > 0 ? Math.round((masteredCount / entries.length) * 100) : 0;

    // Estimated reading minutes fallback if sessions table is just starting
    const totalMinutesAllTime = sessions.reduce((acc, s) => acc + (s.minutes_spent ?? 0), 0);
    const displayMinutes =
      minutesThisMonth > 0 ? minutesThisMonth : totalMinutesAllTime > 0 ? totalMinutesAllTime : Math.round(pagesThisMonth * 1.4);

    // Per-book vocab density
    const bookCounts = new Map<string, number>();
    for (const e of entries) {
      if (e.book_id) bookCounts.set(e.book_id, (bookCounts.get(e.book_id) ?? 0) + 1);
    }
    const densityRows = books
      .map((b) => {
        const count = bookCounts.get(b.id) ?? 0;
        const perCh = count / Math.max(1, b.chapter_count);
        return { book: b, count, perCh };
      })
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);

    return {
      streaks,
      heatmap,
      activeDaysThisMonth,
      pagesThisMonth,
      chaptersThisMonth,
      displayMinutes,
      finishedBooks,
      readingBooks,
      wordsThisMonth,
      masteredCount,
      wordCount,
      phraseCount,
      masteryPct,
      densityRows,
    };
  }, [books, entries, sessions]);

  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'long' });

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 pb-24 pt-10 sm:px-8 sm:pt-12 animate-fade-up">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ color: 'var(--accent)' }}
          >
            Reading Metrics
          </p>
          <h1 className="font-editorial mt-1.5 text-4xl font-medium tracking-[-0.025em] sm:text-[44px]">
            Stats
          </h1>
        </div>

        <ExportMenu books={books} entries={entries} />
      </div>

      {loading ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-3xl border"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            />
          ))}
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          {/* Top editorial KPI cards */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="editorial-card rounded-3xl p-6">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
                <Flame className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Streak</span>
              </div>
              <p className="font-editorial mt-3 text-4xl font-medium tabular-nums">
                {metrics.streaks.current}{' '}
                <span className="text-base font-normal" style={{ color: 'var(--muted)' }}>
                  {metrics.streaks.current === 1 ? 'day' : 'days'}
                </span>
              </p>
              <p className="mt-1.5 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                Best: {metrics.streaks.longest} · {metrics.activeDaysThisMonth} active in {monthLabel}
              </p>
            </div>

            <div className="editorial-card rounded-3xl p-6">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
                <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Finished</span>
              </div>
              <p className="font-editorial mt-3 text-4xl font-medium tabular-nums">
                {metrics.finishedBooks}
              </p>
              <p className="mt-1.5 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                {metrics.readingBooks} reading · {books.length} total on shelf
              </p>
            </div>

            <div className="editorial-card rounded-3xl p-6">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
                <Clock className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>{monthLabel}</span>
              </div>
              <p className="font-editorial mt-3 text-4xl font-medium tabular-nums">
                {metrics.pagesThisMonth}{' '}
                <span className="text-base font-normal" style={{ color: 'var(--muted)' }}>
                  pgs
                </span>
              </p>
              <p className="mt-1.5 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                {metrics.chaptersThisMonth} ch · ~{formatDuration(metrics.displayMinutes)} reading
              </p>
            </div>

            <div className="editorial-card rounded-3xl p-6">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--muted)' }}>
                <GraduationCap className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Mastered</span>
              </div>
              <p className="font-editorial mt-3 text-4xl font-medium tabular-nums" style={{ color: 'var(--accent)' }}>
                {metrics.masteredCount}
                <span className="text-base font-normal" style={{ color: 'var(--muted)' }}>
                  {' '}
                  / {entries.length}
                </span>
              </p>
              <p className="mt-1.5 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                +{metrics.wordsThisMonth} saved in {monthLabel}
              </p>
            </div>
          </div>

          {/* Heatmap + English progress row */}
          <div className="grid gap-5 lg:grid-cols-3">
            <section className="editorial-card rounded-3xl p-6 lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p
                    className="text-[11px] font-semibold uppercase tracking-[0.18em]"
                    style={{ color: 'var(--muted)' }}
                  >
                    Consistency
                  </p>
                  <h2 className="font-editorial mt-1 text-2xl font-medium">
                    Last 30 days
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--muted)' }}>
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <span
                      key={lvl}
                      className="h-3 w-3 rounded-[4px]"
                      style={{
                        backgroundColor:
                          lvl === 0
                            ? 'var(--surface-subtle)'
                            : lvl === 1
                            ? 'color-mix(in srgb, var(--accent) 28%, var(--surface-subtle))'
                            : lvl === 2
                            ? 'color-mix(in srgb, var(--accent) 52%, var(--surface-subtle))'
                            : lvl === 3
                            ? 'color-mix(in srgb, var(--accent) 76%, var(--surface-subtle))'
                            : 'var(--accent)',
                      }}
                    />
                  ))}
                  <span>More</span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-10 gap-2 sm:gap-2.5">
                {metrics.heatmap.map((day) => {
                  const bg =
                    day.level === 0
                      ? 'var(--surface-subtle)'
                      : day.level === 1
                      ? 'color-mix(in srgb, var(--accent) 28%, var(--surface-subtle))'
                      : day.level === 2
                      ? 'color-mix(in srgb, var(--accent) 52%, var(--surface-subtle))'
                      : day.level === 3
                      ? 'color-mix(in srgb, var(--accent) 76%, var(--surface-subtle))'
                      : 'var(--accent)';
                  return (
                    <div
                      key={day.date}
                      title={`${day.label}: ${day.pages} ${day.pages === 1 ? 'page' : 'pages'} (${Math.round(day.minutes)}m)`}
                      aria-label={`${day.label}, ${day.pages} pages read`}
                      className="aspect-square rounded-lg border transition-transform hover:scale-105"
                      style={{
                        backgroundColor: bg,
                        borderColor:
                          day.level > 0
                            ? 'color-mix(in srgb, var(--accent) 30%, transparent)'
                            : 'var(--border)',
                      }}
                    />
                  );
                })}
              </div>

              {sessions.length === 0 && (
                <p className="mt-4 text-xs" style={{ color: 'var(--muted)' }}>
                  Turn pages in any book to start filling your reading heatmap.
                </p>
              )}
            </section>

            <section className="editorial-card flex flex-col rounded-3xl p-6">
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.18em]"
                style={{ color: 'var(--muted)' }}
              >
                English Evolution
              </p>
              <h2 className="font-editorial mt-1 text-2xl font-medium">
                Saved vs. Mastered
              </h2>

              <div className="mt-6">
                <div className="mb-2 flex items-baseline justify-between text-xs tabular-nums">
                  <span style={{ color: 'var(--ink-soft)' }}>Mastery rate</span>
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {metrics.masteryPct}%
                  </span>
                </div>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${metrics.masteryPct}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              </div>

              <div
                className="mt-6 grid grid-cols-2 gap-3 border-t pt-5"
                style={{ borderColor: 'var(--border)' }}
              >
                <div>
                  <p className="font-editorial text-2xl font-medium tabular-nums">
                    {metrics.wordCount}
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Words
                  </p>
                </div>
                <div>
                  <p className="font-editorial text-2xl font-medium tabular-nums">
                    {metrics.phraseCount}
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                    Phrases & phrasal verbs
                  </p>
                </div>
              </div>

              <Link
                href="/vocabulary"
                className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-full border py-2 text-xs font-medium transition-colors hover:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--ink)',
                  marginTop: '20px',
                }}
              >
                <span>Practice in Context Quiz</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </section>
          </div>

          {/* Vocabulary density per book */}
          <section className="editorial-card rounded-3xl p-6">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p
                  className="text-[11px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Vocabulary Density
                </p>
                <h2 className="font-editorial mt-1 text-2xl font-medium">
                  Which books teach you the most
                </h2>
              </div>
              <span className="text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                {metrics.densityRows.length}{' '}
                {metrics.densityRows.length === 1 ? 'book' : 'books'} with saved words
              </span>
            </div>

            {metrics.densityRows.length === 0 ? (
              <p className="py-6 text-sm" style={{ color: 'var(--muted)' }}>
                Save words while reading to see vocabulary density per book.
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {metrics.densityRows.map(({ book, count, perCh }) => {
                  const maxCount = metrics.densityRows[0]?.count || 1;
                  const widthPct = Math.max(8, Math.round((count / maxCount) * 100));
                  return (
                    <div
                      key={book.id}
                      className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                    >
                      <div className="min-w-0 sm:w-5/12">
                        <Link
                          href={`/read/${book.id}`}
                          className="font-editorial block truncate text-[16px] font-medium hover:opacity-75"
                        >
                          {book.title}
                        </Link>
                        <p className="truncate text-xs" style={{ color: 'var(--muted)' }}>
                          {book.author}
                        </p>
                      </div>

                      <div className="flex flex-1 items-center gap-3">
                        <div
                          className="h-2 flex-1 overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--surface-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: 'var(--accent)',
                            }}
                          />
                        </div>
                        <span
                          className="w-32 shrink-0 text-right text-xs font-medium tabular-nums"
                          style={{ color: 'var(--ink-soft)' }}
                        >
                          {count} {count === 1 ? 'word' : 'words'} · ~{Math.max(1, Math.round(perCh))}/ch
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
