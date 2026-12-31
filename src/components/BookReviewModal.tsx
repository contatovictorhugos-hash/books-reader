'use client';

import { useEffect, useState } from 'react';
import { Loader2, Star, X } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import type { BookRecord, ReadingStatus } from '@/types/reader';

const STATUS_OPTIONS: Array<{ id: ReadingStatus; label: string }> = [
  { id: 'want_to_read', label: 'Want to read' },
  { id: 'reading', label: 'Reading' },
  { id: 'finished', label: 'Finished' },
];

export function deriveReadingStatus(book: BookRecord): ReadingStatus {
  if (book.reading_status) return book.reading_status;
  if (book.overall_progress >= 0.98) return 'finished';
  if (book.overall_progress > 0) return 'reading';
  return 'want_to_read';
}

export function BookReviewModal({
  book,
  defaultStatus,
  onClose,
  onSaved,
}: {
  book: BookRecord;
  defaultStatus?: ReadingStatus;
  onClose: () => void;
  onSaved: (updated: BookRecord) => void;
}) {
  const { user } = useUserSession();
  const [status, setStatus] = useState<ReadingStatus>(
    defaultStatus ?? deriveReadingStatus(book)
  );
  const [rating, setRating] = useState<number | null>(
    typeof book.rating === 'number' ? book.rating : null
  );
  const [hoveredStar, setHoveredStar] = useState<number | null>(null);
  const [review, setReview] = useState(book.review ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    setSaving(true);
    setError(null);
    try {
      const trimmedReview = review.slice(0, 2000).trim();
      const finishedAt =
        status === 'finished'
          ? book.finished_at ?? new Date().toISOString()
          : null;

      const supabase = getSupabaseClient();
      const { error: updateErr } = await supabase
        .from('books')
        .update({
          reading_status: status,
          rating,
          review: trimmedReview,
          finished_at: finishedAt,
          updated_at: new Date().toISOString(),
        })
        .eq('id', book.id)
        .eq('user_id', user.id);

      if (updateErr) throw updateErr;

      onSaved({
        ...book,
        reading_status: status,
        rating,
        review: trimmedReview,
        finished_at: finishedAt,
      });
      onClose();
    } catch {
      setError('Could not save your rating. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const activeStar = hoveredStar ?? rating ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div
        className="fixed inset-0 backdrop-blur-[2px]"
        style={{ backgroundColor: 'rgba(18, 18, 17, 0.4)' }}
        onClick={onClose}
      />

      <form
        role="dialog"
        aria-modal="true"
        aria-label={`Rate and review ${book.title}`}
        onSubmit={handleSave}
        className="animate-fade-up relative z-10 w-full max-w-md rounded-t-3xl border p-6 sm:rounded-3xl"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full sm:hidden"
          style={{ backgroundColor: 'var(--border-strong)' }}
        />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p
              className="text-[10px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: 'var(--accent)' }}
            >
              Book Notes
            </p>
            <h2 className="font-editorial mt-1 line-clamp-2 text-2xl font-medium leading-tight">
              {book.title}
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
              {book.author}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rating dialog"
            className="rounded-full p-1.5 hover:opacity-75 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Status segmented pills */}
        <div className="mt-6">
          <p
            className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em]"
            style={{ color: 'var(--muted)' }}
          >
            Status
          </p>
          <div
            className="grid grid-cols-3 rounded-full border p-1"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
            role="group"
            aria-label="Reading status"
          >
            {STATUS_OPTIONS.map((opt) => {
              const active = status === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className="rounded-full px-2 py-1.5 text-xs font-medium transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--surface)' : 'transparent',
                    color: active ? 'var(--ink)' : 'var(--muted)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Star rating */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <p
              className="text-[10px] font-semibold uppercase tracking-[0.18em]"
              style={{ color: 'var(--muted)' }}
            >
              Rating
            </p>
            {rating !== null && (
              <button
                type="button"
                onClick={() => setRating(null)}
                className="text-[11px] font-medium hover:opacity-75 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                Clear
              </button>
            )}
          </div>
          <div
            className="flex items-center gap-2"
            onMouseLeave={() => setHoveredStar(null)}
            role="group"
            aria-label="Star rating"
          >
            {[1, 2, 3, 4, 5].map((value) => {
              const filled = value <= activeStar;
              return (
                <button
                  key={value}
                  type="button"
                  onMouseEnter={() => setHoveredStar(value)}
                  onClick={() => setRating((prev) => (prev === value ? null : value))}
                  aria-label={`Rate ${value} out of 5 stars`}
                  aria-pressed={rating === value}
                  className="rounded-full p-1 transition-transform hover:scale-110 cursor-pointer"
                >
                  <Star
                    className="h-6 w-6"
                    strokeWidth={1.6}
                    style={{
                      color: filled ? 'var(--accent)' : 'var(--border-strong)',
                      fill: filled ? 'var(--accent)' : 'transparent',
                    }}
                  />
                </button>
              );
            })}
            <span
              className="ml-2 text-xs font-medium tabular-nums"
              style={{ color: rating ? 'var(--ink)' : 'var(--muted)' }}
            >
              {rating ? `${rating} / 5` : 'Unrated'}
            </span>
          </div>
        </div>

        {/* Short review */}
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <label
              htmlFor="book-review-textarea"
              className="text-[10px] font-semibold uppercase tracking-[0.18em]"
              style={{ color: 'var(--muted)' }}
            >
              Short review
            </label>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
              {review.length}/2000
            </span>
          </div>
          <textarea
            id="book-review-textarea"
            value={review}
            onChange={(e) => setReview(e.target.value.slice(0, 2000))}
            rows={4}
            maxLength={2000}
            placeholder="First impressions, favorite themes, or a quick takeaway…"
            className="w-full resize-none rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed outline-none transition-colors focus:border-[var(--accent)]"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg)',
              color: 'var(--ink)',
            }}
          />
        </div>

        {error && (
          <p className="mt-3 text-xs" style={{ color: 'var(--accent)' }}>
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border px-4 py-2 text-xs font-medium cursor-pointer hover:opacity-80"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg)',
              color: 'var(--ink-soft)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{saving ? 'Saving…' : 'Save notes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
