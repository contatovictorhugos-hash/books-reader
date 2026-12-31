'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Loader2,
  AlertCircle,
  Sparkles,
  Check,
  ChevronDown,
  Shuffle,
} from 'lucide-react';
import { parseEpubMetadata } from '@/lib/epub';
import {
  SAMPLE_CLASSICS,
  createSampleClassicEpub,
  type SampleClassicMeta,
} from '@/lib/sample-epub';
import { getSupabaseClient } from '@/lib/supabase';
import { useUserSession } from '@/lib/user-session';
import type { BookRecord } from '@/types/reader';

interface EpubUploaderProps {
  onUploaded: (book: BookRecord) => void;
  compact?: boolean;
  existingTitles?: string[];
}

function extensionFromMime(mime: string | null): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

export function EpubUploader({
  onUploaded,
  compact = false,
  existingTitles = [],
}: EpubUploaderProps) {
  const { user } = useUserSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const normalizedExisting = new Set(
    existingTitles.map((t) => t.trim().toLowerCase())
  );

  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleFile = async (file: File) => {
    setError(null);
    if (!user) {
      setError('Please sign in first to upload books.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.epub')) {
      setError('Please choose a valid .epub file.');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError('File exceeds the 50 MB limit.');
      return;
    }

    setBusy(true);
    setProgress(15);
    try {
      setStatus('Reading chapters & metadata…');
      const parsed = await parseEpubMetadata(file);

      const supabase = getSupabaseClient();
      const id = crypto.randomUUID();
      const epubPath = `${user.id}/${id}.epub`;

      setProgress(45);
      setStatus(`Uploading “${parsed.title}”…`);
      const { error: epubUploadErr } = await supabase.storage
        .from('epubs')
        .upload(epubPath, file, {
          contentType: 'application/epub+zip',
          upsert: false,
        });

      if (epubUploadErr) {
        throw new Error(`Storage upload failed: ${epubUploadErr.message}`);
      }

      let coverPath: string | null = null;
      let coverUrl: string | null = null;

      if (parsed.coverBlob && parsed.coverMimeType !== 'image/svg+xml') {
        setProgress(75);
        setStatus('Preserving cover art…');
        const ext = extensionFromMime(parsed.coverMimeType);
        coverPath = `${user.id}/${id}.${ext}`;
        const { error: coverUploadErr } = await supabase.storage
          .from('covers')
          .upload(coverPath, parsed.coverBlob, {
            contentType: parsed.coverMimeType ?? 'image/jpeg',
            upsert: false,
          });

        if (!coverUploadErr) {
          const { data: signed } = await supabase.storage
            .from('covers')
            .createSignedUrl(coverPath, 3600);
          coverUrl = signed?.signedUrl ?? null;
        } else {
          coverPath = null;
        }
      }

      setProgress(92);
      setStatus('Shelving book…');
      const { data: inserted, error: insertErr } = await supabase
        .from('books')
        .insert({
          id,
          user_id: user.id,
          title: parsed.title,
          author: parsed.author,
          language: parsed.language,
          description: parsed.description,
          cover_path: coverPath,
          cover_url: null,
          epub_path: epubPath,
          file_size_bytes: file.size,
          toc: parsed.toc,
          chapter_count: parsed.chapterCount,
          current_chapter_index: 0,
          scroll_progress: 0,
          overall_progress: 0,
        })
        .select('*')
        .single();

      if (insertErr || !inserted) {
        throw new Error(insertErr?.message ?? 'Could not save book record.');
      }

      setProgress(100);
      setStatus(null);
      onUploaded({ ...(inserted as BookRecord), cover_url: coverUrl });
    } catch (err) {
      setStatus(null);
      setProgress(0);
      setError(err instanceof Error ? err.message : 'Failed to process EPUB file.');
    } finally {
      setBusy(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleLoadClassic = async (classic: SampleClassicMeta) => {
    if (busy) return;
    setMenuOpen(false);
    setError(null);
    setBusy(true);
    setStatus(`Preparing “${classic.title}”…`);
    try {
      const sampleFile = await createSampleClassicEpub(classic.id);
      setBusy(false);
      await handleFile(sampleFile);
    } catch {
      setBusy(false);
      setStatus(null);
      setError('Could not generate the sample classic.');
    }
  };

  const handlePickRandomUnadded = () => {
    const missing = SAMPLE_CLASSICS.filter(
      (c) => !normalizedExisting.has(c.title.toLowerCase())
    );
    const pool = missing.length > 0 ? missing : SAMPLE_CLASSICS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      void handleLoadClassic(picked);
    }
  };

  const renderClassicsMenu = (align: 'left' | 'right') => (
    <div
      role="menu"
      aria-label="Free English classics"
      onClick={(e) => e.stopPropagation()}
      className={`animate-popover-in absolute z-40 mt-2 w-[300px] max-w-[calc(100vw-2rem)] rounded-2xl border p-2 text-left sm:w-[330px] ${
        align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2 sm:left-0 sm:translate-x-0'
      }`}
      style={{
        borderColor: 'var(--border-strong)',
        backgroundColor: 'var(--surface)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-2.5 pb-2 pt-1"
        style={{ borderColor: 'var(--border)' }}
      >
        <div>
          <p
            className="text-[10px] font-semibold uppercase tracking-[0.18em]"
            style={{ color: 'var(--accent)' }}
          >
            Starter Classics
          </p>
          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>
            Free short stories to practice English
          </p>
        </div>
        <button
          type="button"
          onClick={handlePickRandomUnadded}
          disabled={busy}
          title="Add a classic not yet on your shelf"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
          style={{
            borderColor: 'var(--border)',
            backgroundColor: 'var(--bg)',
            color: 'var(--ink-soft)',
          }}
        >
          <Shuffle className="h-3 w-3" style={{ color: 'var(--accent)' }} />
          <span>Surprise me</span>
        </button>
      </div>

      <div className="mt-1.5 space-y-1">
        {SAMPLE_CLASSICS.map((classic) => {
          const alreadyOnShelf = normalizedExisting.has(classic.title.toLowerCase());
          return (
            <button
              key={classic.id}
              type="button"
              role="menuitem"
              disabled={busy || alreadyOnShelf}
              onClick={() => void handleLoadClassic(classic)}
              className="flex w-full items-start justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-subtle)] disabled:cursor-default disabled:opacity-65 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="font-editorial truncate text-[14px] font-medium leading-snug" style={{ color: 'var(--ink)' }}>
                  {classic.title}
                </p>
                <p className="truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                  {classic.author} · {classic.year} · {classic.level} · {classic.readTime}
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                  {classic.tagline}
                </p>
              </div>
              {alreadyOnShelf ? (
                <span
                  className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--muted)',
                  }}
                >
                  <Check className="h-3 w-3" />
                  <span>Added</span>
                </span>
              ) : (
                <span
                  className="mt-1 shrink-0 text-[11px] font-medium"
                  style={{ color: 'var(--accent)' }}
                >
                  Add
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const remainingCount = SAMPLE_CLASSICS.filter(
    (c) => !normalizedExisting.has(c.title.toLowerCase())
  ).length;

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept=".epub,application/epub+zip"
        className="hidden"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />

      {compact ? (
        <div className="flex flex-wrap items-center gap-2">
          <div ref={menuRef} className="relative">
            <button
              type="button"
              disabled={busy}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors hover:border-[var(--accent)] disabled:opacity-60 cursor-pointer"
              style={{
                borderColor: menuOpen ? 'var(--accent)' : 'var(--border-strong)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink-soft)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>Free classics</span>
              {remainingCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {remainingCount}
                </span>
              )}
              <ChevronDown className="h-3 w-3 opacity-65" />
            </button>

            {menuOpen && renderClassicsMenu('right')}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer shadow-sm"
            style={{
              backgroundColor: 'var(--ink)',
              color: 'var(--bg)',
            }}
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{status ?? 'Uploading…'}</span>
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>Add EPUB</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f && !busy) void handleFile(f);
          }}
          onClick={() => {
            if (!busy) inputRef.current?.click();
          }}
          className="editorial-card group relative rounded-3xl px-6 py-12 text-center transition-all duration-200 cursor-pointer sm:px-12 sm:py-14"
          style={{
            borderColor: dragging ? 'var(--accent)' : 'var(--border)',
            backgroundColor: dragging ? 'var(--accent-soft)' : 'var(--surface)',
            transform: dragging ? 'scale(1.01)' : undefined,
          }}
        >
          <div className="mx-auto flex max-w-md flex-col items-center">
            <div
              className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border transition-transform duration-200 group-hover:-translate-y-0.5"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--bg)',
                color: 'var(--accent)',
              }}
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Upload className="h-5 w-5" strokeWidth={1.6} />
              )}
            </div>

            <p className="font-editorial text-2xl font-medium tracking-[-0.015em]">
              {busy ? status ?? 'Preparing book…' : 'Drop an .epub onto the shelf'}
            </p>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              EPUB 2 &amp; 3 files up to 50 MB. Parsed and sanitized locally in your browser with chapters, covers, and table of contents preserved.
            </p>

            {busy ? (
              <div
                className="mt-6 h-1.5 w-56 overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--surface-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progress}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
            ) : (
              <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row">
                <span
                  className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium transition-opacity group-hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--ink)',
                    color: 'var(--bg)',
                  }}
                >
                  Choose .epub file
                </span>

                <div ref={menuRef} className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-[13px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer"
                    style={{
                      borderColor: menuOpen ? 'var(--accent)' : 'var(--border-strong)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--ink-soft)',
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Try a free classic ({SAMPLE_CLASSICS.length})</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-65" />
                  </button>

                  {menuOpen && renderClassicsMenu('left')}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          className="mt-3.5 flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
