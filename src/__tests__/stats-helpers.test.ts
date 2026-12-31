import { describe, expect, it } from 'vitest';
import { computeStreaks, formatDuration, toLocalDateKey } from '@/lib/stats-helpers';

describe('stats-helpers', () => {
  it('formats durations cleanly across minutes and hours', () => {
    expect(formatDuration(-5)).toBe('0m');
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(42.4)).toBe('42m');
    expect(formatDuration(60)).toBe('1h');
    expect(formatDuration(125)).toBe('2h 5m');
  });

  it('formats local date keys with zero-padding', () => {
    expect(toLocalDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toLocalDateKey(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('computes current and longest streaks accurately', () => {
    const refToday = new Date(2026, 11, 31); // 2026-12-31

    expect(computeStreaks(new Set(), refToday)).toEqual({ current: 0, longest: 0 });

    // Active today and past 2 days -> current 3, longest 4 from earlier run
    const dates = new Set([
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
    ]);
    expect(computeStreaks(dates, refToday)).toEqual({ current: 3, longest: 4 });

    // Yesterday active (today not logged yet) still preserves streak
    const yesterdayOnly = new Set(['2026-12-28', '2026-12-29', '2026-12-30']);
    expect(computeStreaks(yesterdayOnly, refToday)).toEqual({ current: 3, longest: 3 });

    // Gap of 2 days breaks current streak
    const broken = new Set(['2026-12-26', '2026-12-27', '2026-12-28']);
    expect(computeStreaks(broken, refToday)).toEqual({ current: 0, longest: 3 });
  });
});
