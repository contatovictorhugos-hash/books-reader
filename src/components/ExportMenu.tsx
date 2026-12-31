'use client';

import { useEffect, useRef, useState } from 'react';
import { BookMarked, Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import { buildAnkiVocabCsv, buildGoodreadsCsv, downloadCsv } from '@/lib/export-csv';
import type { BookRecord, VocabEntry } from '@/types/reader';

export function ExportMenu({
  books,
  entries,
}: {
  books?: BookRecord[];
  entries?: VocabEntry[];
}) {
  const { user } = useUserSession();
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState<'goodreads' | 'anki' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleExportGoodreads = async () => {
    if (!user || exporting) return;
    setExporting('goodreads');
    try {
      let data = books;
      if (!data) {
        const supabase = getSupabaseClient();
        const res = await supabase
          .from('books')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
        data = (res.data ?? []) as BookRecord[];
      }
      const csv = buildGoodreadsCsv(data);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(`index-goodreads-${stamp}.csv`, csv);
      setOpen(false);
    } finally {
      setExporting(null);
    }
  };

  const handleExportAnki = async () => {
    if (!user || exporting) return;
    setExporting('anki');
    try {
      let data = entries;
      if (!data) {
        const supabase = getSupabaseClient();
        const res = await supabase
          .from('vocab_entries')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
        data = (res.data ?? []) as VocabEntry[];
      }
      const csv = buildAnkiVocabCsv(data);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsv(`index-vocabulary-anki-${stamp}.csv`, csv);
      setOpen(false);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Export library or vocabulary CSV"
        className="inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer"
        style={{
          borderColor: open ? 'var(--accent)' : 'var(--border)',
          backgroundColor: 'var(--surface)',
          color: 'var(--ink-soft)',
        }}
      >
        <Download className="h-3.5 w-3.5" />
        <span>Export</span>
      </button>

      {open && (
        <div
          role="menu"
          className="animate-popover-in absolute right-0 top-12 z-30 w-64 rounded-2xl border p-1.5"
          style={{
            borderColor: 'var(--border-strong)',
            backgroundColor: 'var(--surface)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={exporting !== null}
            onClick={() => void handleExportGoodreads()}
            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)] disabled:opacity-60 cursor-pointer"
          >
            {exporting === 'goodreads' ? (
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
            ) : (
              <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-medium" style={{ color: 'var(--ink)' }}>
                Goodreads (.csv)
              </p>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Shelf, ratings, dates & reviews
              </p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={exporting !== null}
            onClick={() => void handleExportAnki()}
            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)] disabled:opacity-60 cursor-pointer"
          >
            {exporting === 'anki' ? (
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--accent)' }} />
            ) : (
              <BookMarked className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-medium" style={{ color: 'var(--ink)' }}>
                Vocabulary / Anki (.csv)
              </p>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
                Words, definitions & book quotes
              </p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
