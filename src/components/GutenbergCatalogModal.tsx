'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Loader2,
  Search,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import { useUserSession } from '@/lib/user-session';
import { SAMPLE_CLASSICS, type SampleClassicMeta } from '@/lib/sample-epub';
import type { BookLanguage } from '@/types/reader';

interface CatalogBookItem {
  id: number;
  title: string;
  author: string;
  language: BookLanguage;
  downloadCount: number;
  subjects: string[];
}

interface GutenbergCatalogModalProps {
  existingTitles: string[];
  busy: boolean;
  onClose: () => void;
  onImportFile: (file: File) => Promise<void>;
  onImportStarter: (classic: SampleClassicMeta) => Promise<void>;
}

function formatDownloads(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k downloads`;
  return `${count} downloads`;
}

export function GutenbergCatalogModal({
  existingTitles,
  busy,
  onClose,
  onImportFile,
  onImportStarter,
}: GutenbergCatalogModalProps) {
  const { accessToken } = useUserSession();
  const [tab, setTab] = useState<'gutenberg' | 'starter'>('gutenberg');
  const [lang, setLang] = useState<BookLanguage>('en');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<CatalogBookItem[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<number | string | null>(null);

  const existingSet = new Set(existingTitles.map((t) => t.trim().toLowerCase()));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 320);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (tab !== 'gutenberg' || !accessToken) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          lang,
          page: String(page),
        });
        if (debouncedQuery) params.set('q', debouncedQuery);

        const res = await fetch(`/api/catalog?${params.toString()}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data = (await res.json()) as {
          items?: CatalogBookItem[];
          hasNext?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? 'Could not load Project Gutenberg catalog.');
        }
        if (active) {
          setItems(Array.isArray(data.items) ? data.items : []);
          setHasNext(Boolean(data.hasNext));
        }
      } catch (err) {
        if (active) {
          setItems([]);
          setHasNext(false);
          setError(
            err instanceof Error
              ? err.message
              : 'Project Gutenberg is temporarily unreachable.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [tab, lang, page, debouncedQuery, accessToken]);

  const handleDownloadGutenberg = async (book: CatalogBookItem) => {
    if (!accessToken || importingId !== null || busy) return;
    setImportingId(book.id);
    setError(null);
    try {
      const res = await fetch('/api/catalog', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ gutenbergId: book.id }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error ?? 'Could not download this EPUB.');
      }

      const blob = await res.blob();
      const safeName =
        book.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60) || `gutenberg-${book.id}`;
      const file = new File([blob], `${safeName}.epub`, {
        type: 'application/epub+zip',
      });

      await onImportFile(file);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import book.');
    } finally {
      setImportingId(null);
    }
  };

  const handlePickStarter = async (classic: SampleClassicMeta) => {
    if (importingId !== null || busy) return;
    setImportingId(classic.id);
    try {
      await onImportStarter(classic);
      onClose();
    } finally {
      setImportingId(null);
    }
  };

  const handleSurpriseStarter = () => {
    const missing = SAMPLE_CLASSICS.filter(
      (c) => !existingSet.has(c.title.toLowerCase())
    );
    const pool = missing.length > 0 ? missing : SAMPLE_CLASSICS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) void handlePickStarter(picked);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="fixed inset-0 backdrop-blur-[2px]"
        style={{ backgroundColor: 'rgba(18, 18, 17, 0.42)' }}
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Free public domain classics catalog"
        className="animate-fade-up relative z-10 flex max-h-[88svh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border sm:rounded-3xl"
        style={{
          borderColor: 'var(--border-strong)',
          backgroundColor: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 border-b px-6 pb-4 pt-5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <p
              className="text-[10px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: 'var(--accent)' }}
            >
              Public Domain Library
            </p>
            <h2 className="font-editorial mt-1 text-2xl font-medium leading-tight">
              Free Classics
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close classics catalog"
            className="rounded-full p-1.5 hover:opacity-75 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab switcher */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
        >
          <div
            className="inline-flex rounded-full border p-0.5"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
            role="tablist"
            aria-label="Catalog source"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'gutenberg'}
              onClick={() => setTab('gutenberg')}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  tab === 'gutenberg' ? 'var(--surface-subtle)' : 'transparent',
                color: tab === 'gutenberg' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Project Gutenberg</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'starter'}
              onClick={() => setTab('starter')}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  tab === 'starter' ? 'var(--surface-subtle)' : 'transparent',
                color: tab === 'starter' ? 'var(--ink)' : 'var(--muted)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Instant Excerpts ({SAMPLE_CLASSICS.length})</span>
            </button>
          </div>

          {tab === 'gutenberg' ? (
            <div
              className="inline-flex rounded-full border p-0.5"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--surface)' }}
              role="group"
              aria-label="Catalog language"
            >
              {(['en', 'pt'] as BookLanguage[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    setLang(l);
                    setPage(1);
                  }}
                  className="rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: lang === l ? 'var(--accent-soft)' : 'transparent',
                    color: lang === l ? 'var(--accent)' : 'var(--muted)',
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSurpriseStarter}
              disabled={importingId !== null || busy}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink-soft)',
              }}
            >
              <Shuffle className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>Surprise me</span>
            </button>
          )}
        </div>

        {/* Search input for Gutenberg */}
        {tab === 'gutenberg' && (
          <div className="px-6 pt-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--muted)' }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lang === 'pt'
                    ? 'Search Machado, Eça, Pessoa…'
                    : 'Search Austen, Poe, Dickens, Shelley…'
                }
                aria-label="Search Project Gutenberg books"
                className="w-full rounded-full border py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--ink)',
                }}
              />
            </div>
          </div>
        )}

        {/* Content list */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <div
              className="mb-3 rounded-2xl border px-4 py-3 text-xs"
              style={{
                borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
            >
              <p>{error}</p>
              {tab === 'gutenberg' && (
                <button
                  type="button"
                  onClick={() => setTab('starter')}
                  className="mt-1.5 font-semibold underline cursor-pointer"
                >
                  Open offline Instant Excerpts instead
                </button>
              )}
            </div>
          )}

          {tab === 'gutenberg' ? (
            loading ? (
              <div className="space-y-3 py-6">
                {[0, 1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-16 animate-pulse rounded-2xl border"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                    }}
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="py-12 text-center">
                <p className="font-editorial text-xl">No books found</p>
                <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
                  Try a broader author name or switch between EN and PT.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((book) => {
                  const alreadyOnShelf = existingSet.has(book.title.toLowerCase());
                  const isImporting = importingId === book.id;
                  return (
                    <div
                      key={book.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-colors"
                      style={{
                        borderColor: 'var(--border)',
                        backgroundColor: 'var(--bg)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <h3 className="font-editorial truncate text-[16px] font-medium leading-snug">
                          {book.title}
                        </h3>
                        <p className="truncate text-xs" style={{ color: 'var(--muted)' }}>
                          {book.author}
                          {book.downloadCount > 0
                            ? ` · ${formatDownloads(book.downloadCount)}`
                            : ` · #${book.id}`}
                        </p>
                        {book.subjects.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {book.subjects.map((sub) => (
                              <span
                                key={sub}
                                className="rounded-full px-2 py-0.5 text-[10px]"
                                style={{
                                  backgroundColor: 'var(--surface-subtle)',
                                  color: 'var(--ink-soft)',
                                }}
                              >
                                {sub}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {alreadyOnShelf ? (
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--surface-subtle)',
                            color: 'var(--muted)',
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>On shelf</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={importingId !== null || busy}
                          onClick={() => void handleDownloadGutenberg(book)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                          style={{
                            backgroundColor: 'var(--ink)',
                            color: 'var(--bg)',
                          }}
                        >
                          {isImporting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>{isImporting ? 'Importing…' : 'Add'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              <p className="mb-2 text-xs" style={{ color: 'var(--muted)' }}>
                Condensed short stories built into Index — instant offline fallback when Project Gutenberg is slow.
              </p>
              {SAMPLE_CLASSICS.map((classic) => {
                const alreadyOnShelf = existingSet.has(classic.title.toLowerCase());
                const isImporting = importingId === classic.id;
                return (
                  <div
                    key={classic.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <h3 className="font-editorial truncate text-[16px] font-medium leading-snug">
                        {classic.title}
                      </h3>
                      <p className="truncate text-xs" style={{ color: 'var(--muted)' }}>
                        {classic.author} · {classic.year} · {classic.level} · {classic.readTime} excerpt
                      </p>
                      <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                        {classic.tagline}
                      </p>
                    </div>

                    {alreadyOnShelf ? (
                      <span
                        className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--muted)',
                        }}
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>On shelf</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={importingId !== null || busy}
                        onClick={() => void handlePickStarter(classic)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        style={{ backgroundColor: 'var(--ink)', color: 'var(--bg)' }}
                      >
                        {isImporting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>{isImporting ? 'Adding…' : 'Add'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination footer for Gutenberg */}
        {tab === 'gutenberg' && (page > 1 || hasNext) && (
          <div
            className="flex items-center justify-between border-t px-6 py-3 text-xs"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
          >
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1 font-medium disabled:opacity-35 cursor-pointer"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
              Page {page}
            </span>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1 font-medium disabled:opacity-35 cursor-pointer"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--surface)',
              }}
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
