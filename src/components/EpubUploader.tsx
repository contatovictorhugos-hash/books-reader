'use client';

import { useRef, useState } from 'react';
import { Upload, Loader2, AlertCircle } from 'lucide-react';
import { parseEpubMetadata } from '@/lib/epub';
import { getSupabaseClient } from '@/lib/supabase';
import type { BookRecord } from '@/types/reader';

interface EpubUploaderProps {
  onUploaded: (book: BookRecord) => void;
  compact?: boolean;
}

function extensionFromMime(mime: string | null): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/svg+xml':
      return 'svg';
    default:
      return 'jpg';
  }
}

export function EpubUploader({ onUploaded, compact = false }: EpubUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.epub')) {
      setError('Please choose a valid .epub file.');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError('File exceeds the 50 MB limit.');
      return;
    }

    setBusy(true);
    try {
      setStatus('Reading EPUB metadata & chapters…');
      const parsed = await parseEpubMetadata(file);

      const supabase = getSupabaseClient();
      const id = crypto.randomUUID();
      const epubPath = `${id}.epub`;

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

      if (parsed.coverBlob) {
        setStatus('Saving cover image…');
        const ext = extensionFromMime(parsed.coverMimeType);
        coverPath = `${id}.${ext}`;
        const { error: coverUploadErr } = await supabase.storage
          .from('covers')
          .upload(coverPath, parsed.coverBlob, {
            contentType: parsed.coverMimeType ?? 'image/jpeg',
            upsert: false,
          });

        if (!coverUploadErr) {
          const { data: pub } = supabase.storage.from('covers').getPublicUrl(coverPath);
          coverUrl = pub.publicUrl;
        } else {
          coverPath = null;
        }
      }

      setStatus('Adding book to library…');
      const { data: inserted, error: insertErr } = await supabase
        .from('books')
        .insert({
          id,
          title: parsed.title,
          author: parsed.author,
          language: parsed.language,
          description: parsed.description,
          cover_path: coverPath,
          cover_url: coverUrl,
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

      setStatus(null);
      onUploaded(inserted as BookRecord);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Failed to process EPUB file.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept=".epub,application/epub+zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
        }}
      />

      {compact ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{status ?? 'Uploading…'}</span>
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              <span>Add EPUB</span>
            </>
          )}
        </button>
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
          className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center transition-colors cursor-pointer"
          style={{
            borderColor: dragging ? 'var(--accent)' : 'var(--border)',
            backgroundColor: dragging ? 'var(--accent-soft)' : 'var(--surface)',
          }}
        >
          <div
            className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--surface-subtle)', color: 'var(--accent)' }}
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Upload className="h-5 w-5" strokeWidth={1.75} />
            )}
          </div>
          <p className="font-editorial text-lg font-medium">
            {busy ? status ?? 'Processing…' : 'Drop an English .epub file here'}
          </p>
          <p className="mt-1.5 max-w-sm text-sm" style={{ color: 'var(--muted)' }}>
            Supports EPUB 2 &amp; 3. Parsed and sanitized safely in your browser, stored privately in your library.
          </p>
        </div>
      )}

      {error && (
        <div
          className="mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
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
