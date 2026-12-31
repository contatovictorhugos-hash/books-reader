import type { BookLanguage, MasteryStatus, VocabEntry } from '@/types/reader';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function normalizeBookLanguage(value: string | null | undefined): BookLanguage {
  return value && value.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

export function previewNextIntervalDays(
  currentIntervalDays: number | null | undefined,
  mastery: MasteryStatus
): number {
  const current = Math.max(0, Number(currentIntervalDays) || 0);
  if (mastery === 'learning') {
    return 1;
  }
  if (mastery === 'reviewing') {
    if (current < 3) return 3;
    if (current < 7) return 7;
    if (current < 14) return 14;
    return 21;
  }
  return Math.max(30, current * 2);
}

export function computeNextReview(
  currentIntervalDays: number | null | undefined,
  mastery: MasteryStatus,
  now: Date = new Date()
): { intervalDays: number; nextReviewAt: string } {
  const intervalDays = previewNextIntervalDays(currentIntervalDays, mastery);
  const nextDate = new Date(now.getTime() + intervalDays * MS_PER_DAY);
  return {
    intervalDays,
    nextReviewAt: nextDate.toISOString(),
  };
}

export function isDueForReview(
  entry: Pick<VocabEntry, 'next_review_at'>,
  now: Date = new Date()
): boolean {
  if (!entry.next_review_at) return true;
  const due = new Date(entry.next_review_at);
  if (Number.isNaN(due.getTime())) return true;
  return due.getTime() <= now.getTime();
}

export function formatReviewDue(
  iso: string | null | undefined,
  now: Date = new Date()
): string {
  if (!iso) return 'Due today';
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return 'Due today';

  const diffMs = due.getTime() - now.getTime();
  if (diffMs <= 0) return 'Due today';

  const days = Math.ceil(diffMs / MS_PER_DAY);
  if (days <= 1) return 'Tomorrow';
  return `In ${days}d`;
}

export function getEnglishDisplayTerm(
  entry: Pick<VocabEntry, 'direction' | 'term' | 'translation_pt'>
): string {
  return entry.direction === 'pt-en' ? entry.translation_pt : entry.term;
}

export function getPortugueseDisplayTerm(
  entry: Pick<VocabEntry, 'direction' | 'term' | 'translation_pt'>
): string {
  return entry.direction === 'pt-en' ? entry.term : entry.translation_pt;
}
