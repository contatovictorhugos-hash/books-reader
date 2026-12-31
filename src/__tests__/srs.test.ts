import { describe, expect, it } from 'vitest';
import {
  computeNextReview,
  formatReviewDue,
  getEnglishDisplayTerm,
  getPortugueseDisplayTerm,
  isDueForReview,
  normalizeBookLanguage,
  previewNextIntervalDays,
} from '@/lib/srs';

describe('srs', () => {
  it('normalizes book language codes', () => {
    expect(normalizeBookLanguage('pt-BR')).toBe('pt');
    expect(normalizeBookLanguage('PT')).toBe('pt');
    expect(normalizeBookLanguage('en-US')).toBe('en');
    expect(normalizeBookLanguage(null)).toBe('en');
  });

  it('progresses intervals predictably', () => {
    expect(previewNextIntervalDays(0, 'learning')).toBe(1);
    expect(previewNextIntervalDays(0, 'reviewing')).toBe(3);
    expect(previewNextIntervalDays(3, 'reviewing')).toBe(7);
    expect(previewNextIntervalDays(7, 'reviewing')).toBe(14);
    expect(previewNextIntervalDays(14, 'reviewing')).toBe(21);
    expect(previewNextIntervalDays(0, 'mastered')).toBe(30);
    expect(previewNextIntervalDays(20, 'mastered')).toBe(40);
  });

  it('computes next review ISO timestamp', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const result = computeNextReview(3, 'reviewing', now);
    expect(result.intervalDays).toBe(7);
    expect(result.nextReviewAt).toBe('2026-12-08T00:00:00.000Z');
  });

  it('detects due dates and formats labels cleanly', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    expect(isDueForReview({ next_review_at: '2026-12-10T11:59:59Z' }, now)).toBe(true);
    expect(isDueForReview({ next_review_at: '2026-12-12T12:00:00Z' }, now)).toBe(false);
    expect(formatReviewDue('2026-12-10T10:00:00Z', now)).toBe('Due today');
    expect(formatReviewDue('2026-12-11T10:00:00Z', now)).toBe('Tomorrow');
    expect(formatReviewDue('2026-12-15T12:00:00Z', now)).toBe('In 5d');
  });

  it('swaps English and Portuguese display terms for PT->EN entries', () => {
    const ptEntry = { direction: 'pt-en' as const, term: 'lume', translation_pt: 'flame' };
    expect(getEnglishDisplayTerm(ptEntry)).toBe('flame');
    expect(getPortugueseDisplayTerm(ptEntry)).toBe('lume');

    const enEntry = { direction: 'en-pt' as const, term: 'ember', translation_pt: 'brasa' };
    expect(getEnglishDisplayTerm(enEntry)).toBe('ember');
    expect(getPortugueseDisplayTerm(enEntry)).toBe('brasa');
  });

  it('handles null, negative, and corrupt dates gracefully', () => {
    expect(previewNextIntervalDays(-10, 'reviewing')).toBe(3);
    expect(previewNextIntervalDays(null, 'learning')).toBe(1);
    expect(isDueForReview({ next_review_at: '' })).toBe(true);
    expect(isDueForReview({ next_review_at: 'not-a-date' })).toBe(true);
    expect(formatReviewDue('not-a-date')).toBe('Due today');
  });
});
