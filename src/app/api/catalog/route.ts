import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient } from '@/lib/supabase';
import type { BookLanguage } from '@/types/reader';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_EPUB_BYTES = 25 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const RATE_WINDOW_MS = 60_000;
const MAX_SEARCH_PER_MIN = 30;
const MAX_DOWNLOAD_PER_MIN = 10;

const searchCache = new Map<string, { expiresAt: number; payload: CatalogResponse }>();
const searchBuckets = new Map<string, number[]>();
const downloadBuckets = new Map<string, number[]>();

export interface CatalogBookItem {
  id: number;
  title: string;
  author: string;
  language: BookLanguage;
  downloadCount: number;
  subjects: string[];
}

export interface CatalogResponse {
  items: CatalogBookItem[];
  hasNext: boolean;
  page: number;
  cached: boolean;
}

function isOriginAllowed(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const hosts = new Set<string>([
    'books-reader-nu.vercel.app',
    'localhost:3000',
    '127.0.0.1:3000',
  ]);
  if (process.env.VERCEL_URL) hosts.add(process.env.VERCEL_URL);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    hosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }
  try {
    return hosts.has(new URL(origin).host);
  } catch {
    return false;
  }
}

function isRateLimited(
  buckets: Map<string, number[]>,
  userId: string,
  limit: number
): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (buckets.get(userId) ?? []).filter((t) => t > cutoff);
  if (recent.length >= limit) {
    buckets.set(userId, recent);
    return true;
  }
  recent.push(now);
  buckets.set(userId, recent);
  if (buckets.size > 500) {
    for (const [k, list] of buckets.entries()) {
      const pruned = list.filter((t) => t > cutoff);
      if (pruned.length === 0) buckets.delete(k);
      else buckets.set(k, pruned);
    }
  }
  return false;
}

function isAllowedGutenbergHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'www.gutenberg.org' || h === 'gutenberg.org' || h.endsWith('.gutenberg.org');
}

async function authenticateRequest(req: NextRequest) {
  const authHeader = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const token = match?.[1]?.trim();
  if (!token) return null;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

function normalizeAuthor(raw: string | undefined): string {
  if (!raw) return 'Unknown Author';
  const parts = raw.split(',').map((s) => s.trim());
  if (parts.length === 2 && parts[0] && parts[1]) {
    return `${parts[1]} ${parts[0]}`.slice(0, 120);
  }
  return raw.trim().slice(0, 120);
}

interface GutendexBook {
  id?: unknown;
  title?: unknown;
  authors?: Array<{ name?: string }>;
  languages?: string[];
  subjects?: string[];
  download_count?: unknown;
  formats?: Record<string, string>;
}

async function fetchGutenbergEpubWithSafeRedirects(startUrl: string): Promise<ArrayBuffer | null> {
  let currentUrl = startUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    if (parsed.protocol !== 'https:' || !isAllowedGutenbergHost(parsed.hostname)) {
      return null;
    }

    const res = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'IndexReader/1.0 (public-domain EPUB importer)',
        Accept: 'application/epub+zip, application/octet-stream;q=0.9',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return null;
      currentUrl = new URL(location, parsed).toString();
      continue;
    }

    if (!res.ok) return null;

    const declaredLength = Number(res.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_EPUB_BYTES) {
      return null;
    }

    const reader = res.body?.getReader();
    if (!reader) return null;

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_EPUB_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    }

    if (total < 100) return null;

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    // Verify ZIP/EPUB magic bytes: PK\x03\x04
    if (
      merged[0] !== 0x50 ||
      merged[1] !== 0x4b ||
      merged[2] !== 0x03 ||
      merged[3] !== 0x04
    ) {
      return null;
    }

    return merged.buffer;
  }

  return null;
}

export async function GET(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403, headers: NO_STORE });
  }

  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE });
  }

  if (isRateLimited(searchBuckets, user.id, MAX_SEARCH_PER_MIN)) {
    return NextResponse.json(
      { error: 'Too many catalog searches. Please wait a moment.' },
      { status: 429, headers: NO_STORE }
    );
  }

  const url = new URL(req.url);
  const rawQuery = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const lang: BookLanguage = url.searchParams.get('lang') === 'pt' ? 'pt' : 'en';
  const rawPage = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 && rawPage <= 25 ? rawPage : 1;

  const cacheKey = `${lang}:${page}:${rawQuery.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ...cached.payload, cached: true }, { headers: NO_STORE });
  }

  const upstream = new URL('https://gutendex.com/books/');
  upstream.searchParams.set('languages', lang);
  upstream.searchParams.set('mime_type', 'application/epub+zip');
  upstream.searchParams.set('page', String(page));
  if (rawQuery) {
    upstream.searchParams.set('search', rawQuery);
  }

  try {
    const res = await fetch(upstream.toString(), {
      headers: {
        'User-Agent': 'IndexReader/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: 'Project Gutenberg catalog is temporarily unavailable.' },
        { status: 502, headers: NO_STORE }
      );
    }

    const data = (await res.json()) as {
      next?: string | null;
      results?: GutendexBook[];
    };

    const items: CatalogBookItem[] = [];
    for (const raw of Array.isArray(data.results) ? data.results : []) {
      const id = typeof raw.id === 'number' && Number.isInteger(raw.id) && raw.id > 0 ? raw.id : null;
      const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 180) : '';
      if (!id || !title) continue;

      const hasEpub = Boolean(
        raw.formats &&
          (raw.formats['application/epub+zip'] ||
            Object.keys(raw.formats).some((k) => k.startsWith('application/epub')))
      );
      if (!hasEpub) continue;

      const primaryAuthor = Array.isArray(raw.authors) ? raw.authors[0]?.name : undefined;
      const detectedLang: BookLanguage =
        Array.isArray(raw.languages) && raw.languages.includes('pt') ? 'pt' : 'en';
      const subjects = Array.isArray(raw.subjects)
        ? raw.subjects
            .filter((s): s is string => typeof s === 'string')
            .slice(0, 2)
            .map((s) => s.split(' -- ')[0].trim().slice(0, 48))
        : [];

      items.push({
        id,
        title,
        author: normalizeAuthor(primaryAuthor),
        language: detectedLang,
        downloadCount:
          typeof raw.download_count === 'number' && Number.isFinite(raw.download_count)
            ? raw.download_count
            : 0,
        subjects,
      });
    }

    const payload: CatalogResponse = {
      items,
      hasNext: Boolean(data.next),
      page,
      cached: false,
    };

    // Prune expired cache entries lightly
    if (searchCache.size > 150) {
      const now = Date.now();
      for (const [k, v] of searchCache.entries()) {
        if (v.expiresAt <= now) searchCache.delete(k);
      }
    }
    searchCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, payload });

    return NextResponse.json(payload, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: 'Project Gutenberg took too long to respond. Try the built-in classics below.' },
      { status: 504, headers: NO_STORE }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403, headers: NO_STORE });
  }

  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401, headers: NO_STORE });
  }

  if (isRateLimited(downloadBuckets, user.id, MAX_DOWNLOAD_PER_MIN)) {
    return NextResponse.json(
      { error: 'Too many downloads. Please wait a moment.' },
      { status: 429, headers: NO_STORE }
    );
  }

  let gutenbergId: number | null = null;
  try {
    const raw = await req.text();
    if (raw.length > 512) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413, headers: NO_STORE });
    }
    const parsed = JSON.parse(raw) as { gutenbergId?: unknown };
    if (
      typeof parsed?.gutenbergId === 'number' &&
      Number.isInteger(parsed.gutenbergId) &&
      parsed.gutenbergId >= 1 &&
      parsed.gutenbergId <= 999999
    ) {
      gutenbergId = parsed.gutenbergId;
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400, headers: NO_STORE });
  }

  if (!gutenbergId) {
    return NextResponse.json(
      { error: 'Please provide a valid numeric gutenbergId.' },
      { status: 400, headers: NO_STORE }
    );
  }

  // Strictly allowlisted URL construction (never accepts client-supplied URLs)
  const candidates = [
    `https://www.gutenberg.org/ebooks/${gutenbergId}.epub3.images`,
    `https://www.gutenberg.org/ebooks/${gutenbergId}.epub.noimages`,
  ];

  try {
    let epubBuffer: ArrayBuffer | null = null;
    for (const candidate of candidates) {
      epubBuffer = await fetchGutenbergEpubWithSafeRedirects(candidate);
      if (epubBuffer) break;
    }

    if (!epubBuffer) {
      return NextResponse.json(
        { error: 'Could not download EPUB for this Project Gutenberg title.' },
        { status: 502, headers: NO_STORE }
      );
    }

    return new NextResponse(epubBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/epub+zip',
        'Content-Disposition': `attachment; filename="gutenberg-${gutenbergId}.epub"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Download from Project Gutenberg timed out.' },
      { status: 504, headers: NO_STORE }
    );
  }
}
