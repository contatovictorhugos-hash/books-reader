'use client';

import { useRef, useState } from 'react';
import { Upload, Loader2, AlertCircle, Globe } from 'lucide-react';
import { parseEpubMetadata } from '@/lib/epub';
import { createSampleClassicEpub, type SampleClassicMeta } from '@/lib/sample-epub';
import { GutenbergCatalogModal } from '@/components/GutenbergCatalogModal';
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
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);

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

  const handleLoadStarter = async (classic: SampleClassicMeta) => {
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
      setError('Could not generate the starter excerpt.');
    }
  };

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
          <button
            type="button"
            disabled={busy}
            onClick={() => setCatalogOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors hover:border-[var(--accent)] disabled:opacity-60 cursor-pointer"
            style={{
              borderColor: 'var(--border-strong)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink-soft)',
            }}
          >
            <Globe className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <span>Free classics</span>
          </button>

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

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCatalogOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-[13px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer"
                  style={{
                    borderColor: 'var(--border-strong)',
                    backgroundColor: 'var(--bg)',
                    color: 'var(--ink-soft)',
                  }}
                >
                  <Globe className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Browse free classics</span>
                </button>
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

      {catalogOpen && (
        <GutenbergCatalogModal
          existingTitles={existingTitles}
          busy={busy}
          onClose={() => setCatalogOpen(false)}
          onImportFile={handleFile}
          onImportStarter={handleLoadStarter}
        />
      )}
    </div>
  );
}
