import { NextRequest, NextResponse } from 'next/server';
import { createAuthedServerSupabase, getSupabaseClient } from '@/lib/supabase';
import type { BookLanguage, TranslationResult, VocabDirection } from '@/types/reader';

export const runtime = 'nodejs';

// Simple per-user sliding-window rate limiter (40 requests / 60s per instance)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 40;
const rateBuckets = new Map<string, number[]>();

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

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

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(userId, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, pruned);
    }
  }
  return false;
}

interface DictPhonetic {
  text?: string;
}

interface DictDefinition {
  definition?: string;
  example?: string;
}

interface DictMeaning {
  partOfSpeech?: string;
  definitions?: DictDefinition[];
}

interface DictEntry {
  phonetic?: string;
  phonetics?: DictPhonetic[];
  meanings?: DictMeaning[];
}

interface WiktionaryDefinition {
  definition?: string;
  parsedExamples?: Array<{ example?: string }>;
}

interface WiktionaryEntry {
  partOfSpeech?: string;
  language?: string;
  definitions?: WiktionaryDefinition[];
}

interface EnglishLookupResult {
  definitionEn: string | null;
  phonetic: string | null;
  partOfSpeech: string | null;
  examples: string[];
  dictProvider: string | null;
}

const EMPTY_DICT: EnglishLookupResult = {
  definitionEn: null,
  phonetic: null,
  partOfSpeech: null,
  examples: [],
  dictProvider: null,
};

function stripHtmlTags(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function buildStemCandidates(rawWord: string): string[] {
  const base = rawWord
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '')
    .toLowerCase();

  if (!base) return [];

  const set = new Set<string>();
  const add = (w: string) => {
    if (w.length >= 2) set.add(w);
  };

  add(base);

  if (base.endsWith("'s")) {
    add(base.slice(0, -2));
  }
  if (base.endsWith('ies') && base.length > 4) {
    add(`${base.slice(0, -3)}y`);
  }
  if (base.endsWith('es') && base.length > 3) {
    add(base.slice(0, -2));
    add(base.slice(0, -1));
  }
  if (base.endsWith('s') && !base.endsWith('ss') && base.length > 3) {
    add(base.slice(0, -1));
  }
  if (base.endsWith('ied') && base.length > 4) {
    add(`${base.slice(0, -3)}y`);
  }
  if (base.endsWith('ed') && base.length > 3) {
    add(base.slice(0, -2));
    add(base.slice(0, -1));
  }
  if (base.endsWith('ing') && base.length > 5) {
    add(base.slice(0, -3));
    add(`${base.slice(0, -3)}e`);
  }
  if (base.endsWith('ly') && base.length > 4) {
    add(base.slice(0, -2));
  }

  return Array.from(set);
}

async function translateWithGoogle(
  text: string,
  sl: string,
  tl: string
): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sl
  )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; IndexReader/1.0)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as unknown[];
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;

  const translated = (data[0] as unknown[])
    .map((chunk) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
    .join('')
    .trim();

  return translated || null;
}

async function translateWithMyMemory(
  text: string,
  pair: string
): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    text
  )}&langpair=${encodeURIComponent(pair)}`;

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    responseData?: { translatedText?: string };
  };
  const translated = data?.responseData?.translatedText?.trim();
  return translated || null;
}

async function lookupDictionaryApi(word: string): Promise<EnglishLookupResult | null> {
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      {
        headers: {
          'User-Agent': 'IndexReader/1.0 (https://books-reader-nu.vercel.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) return null;

    const entries = (await res.json()) as DictEntry[];
    const first = Array.isArray(entries) ? entries[0] : undefined;
    if (!first) return null;

    const phonetic =
      first.phonetic ??
      first.phonetics?.find((p) => p.text && p.text.trim())?.text ??
      null;

    const meaning = first.meanings?.[0];
    const partOfSpeech = meaning?.partOfSpeech ?? null;
    const definitionEn = meaning?.definitions?.[0]?.definition ?? null;

    const examples: string[] = [];
    for (const m of first.meanings ?? []) {
      for (const d of m.definitions ?? []) {
        if (d.example && examples.length < 2) {
          examples.push(d.example);
        }
      }
    }

    if (!definitionEn) return null;

    return {
      definitionEn,
      phonetic,
      partOfSpeech,
      examples,
      dictProvider: 'dictionaryapi',
    };
  } catch {
    return null;
  }
}

async function lookupWiktionary(word: string): Promise<EnglishLookupResult | null> {
  try {
    const res = await fetch(
      `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`,
      {
        headers: {
          'User-Agent': 'IndexReader/1.0 (https://books-reader-nu.vercel.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!res.ok) return null;

    const payload = (await res.json()) as { en?: WiktionaryEntry[] };
    const enEntries = Array.isArray(payload?.en) ? payload.en : [];
    for (const entry of enEntries) {
      const defRaw = entry.definitions?.find((d) => d.definition && stripHtmlTags(d.definition))?.definition;
      if (!defRaw) continue;

      const cleanedDef = stripHtmlTags(defRaw);
      const examples: string[] = [];
      for (const d of entry.definitions ?? []) {
        for (const pe of d.parsedExamples ?? []) {
          if (pe.example && examples.length < 2) {
            examples.push(stripHtmlTags(pe.example));
          }
        }
      }

      return {
        definitionEn: cleanedDef,
        phonetic: null,
        partOfSpeech: entry.partOfSpeech ? entry.partOfSpeech.toLowerCase() : null,
        examples,
        dictProvider: 'wiktionary',
      };
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchEnglishDefinition(rawWord: string): Promise<EnglishLookupResult> {
  const candidates = buildStemCandidates(rawWord);
  if (candidates.length === 0) return EMPTY_DICT;

  for (const candidate of candidates) {
    const hit = await lookupDictionaryApi(candidate);
    if (hit) return hit;
  }

  for (const candidate of candidates) {
    const hit = await lookupWiktionary(candidate);
    if (hit) return hit;
  }

  return EMPTY_DICT;
}

export async function POST(req: NextRequest) {
  try {
    if (!isOriginAllowed(req)) {
      return NextResponse.json(
        { error: 'Forbidden origin.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    // 1. Require valid Supabase Auth JWT
    const authHeader = req.headers.get('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const accessToken = match?.[1]?.trim();

    if (!accessToken) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const baseClient = getSupabaseClient();
    const { data: userData, error: userErr } = await baseClient.auth.getUser(accessToken);
    if (userErr || !userData?.user) {
      return NextResponse.json(
        { error: 'Invalid or expired session.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    if (isRateLimited(userData.user.id)) {
      return NextResponse.json(
        { error: 'Too many lookup requests. Please wait a moment.' },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    const rawBody = await req.text();
    if (rawBody.length > 4096) {
      return NextResponse.json(
        { error: 'Payload too large.' },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    const parsedBody = JSON.parse(rawBody);
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const body = parsedBody as {
      text?: unknown;
      sourceLang?: unknown;
      targetLang?: unknown;
    };
    const rawText = typeof body.text === 'string' ? body.text : '';
    const cleaned = rawText.replace(/\s+/g, ' ').trim();

    if (!cleaned || cleaned.length > 200) {
      return NextResponse.json(
        { error: 'Please provide text between 1 and 200 characters.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const sourceLang: BookLanguage =
      body.sourceLang === 'pt' ? 'pt' : 'en';
    const targetLang: BookLanguage =
      body.targetLang === 'en'
        ? 'en'
        : sourceLang === 'pt'
        ? 'en'
        : 'pt';

    const direction: VocabDirection = sourceLang === 'pt' ? 'pt-en' : 'en-pt';
    const googleSl = sourceLang === 'pt' ? 'pt' : 'en';
    const googleTl = targetLang === 'en' ? 'en' : 'pt-BR';
    const myMemoryPair = sourceLang === 'pt' ? 'pt-BR|en' : 'en|pt-BR';

    const normalizedTerm = cleaned.toLowerCase();
    const isPhrase = /\s/.test(normalizedTerm);
    const cacheKey = `${googleSl}:${googleTl}:${normalizedTerm}`;

    const supabase = createAuthedServerSupabase(accessToken);

    // 1. Check Supabase cache (with cache healing when English definition is missing)
    try {
      const { data: cached } = await supabase
        .from('translation_cache')
        .select('*')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (cached) {
        const translatedText: string = cached.translation_pt;
        let definitionEn: string | null = cached.definition_en ?? null;
        let phonetic: string | null = cached.phonetic ?? null;
        let partOfSpeech: string | null = cached.part_of_speech ?? null;
        let examples: string[] = Array.isArray(cached.examples) ? cached.examples : [];
        let provider: string = cached.provider ?? 'google';

        const dictTarget =
          direction === 'en-pt'
            ? !isPhrase
              ? cleaned
              : null
            : !/\s/.test(translatedText.trim())
            ? translatedText.trim()
            : null;

        if (dictTarget && !definitionEn) {
          const dict = await fetchEnglishDefinition(dictTarget);
          if (dict.definitionEn) {
            definitionEn = dict.definitionEn;
            phonetic = phonetic ?? dict.phonetic;
            partOfSpeech = partOfSpeech ?? dict.partOfSpeech;
            examples = examples.length > 0 ? examples : dict.examples;
            provider = dict.dictProvider
              ? `${provider.split('+')[0]}+${dict.dictProvider}`
              : provider;

            await supabase
              .from('translation_cache')
              .update({
                definition_en: definitionEn,
                phonetic,
                part_of_speech: partOfSpeech,
                examples,
                provider,
              })
              .eq('cache_key', cacheKey);
          }
        }

        const result: TranslationResult = {
          term: cleaned,
          normalizedTerm,
          isPhrase: Boolean(cached.is_phrase),
          direction,
          sourceLang,
          targetLang,
          translatedText,
          translationPt: translatedText,
          definitionEn,
          phonetic,
          partOfSpeech,
          examples,
          provider,
          cached: true,
        };
        return NextResponse.json(result, {
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    } catch (err) {
      console.warn('Translation cache read failed:', err);
    }

    // 2. Translate first (for pt-en, we need the EN word before looking up its EN definition)
    let translationData: { text: string; provider: string } | null = null;
    const translatePromise = (async () => {
      try {
        const googleResult = await translateWithGoogle(cleaned, googleSl, googleTl);
        if (googleResult) return { text: googleResult, provider: 'google' };
      } catch {
        // Fallback below
      }
      try {
        const myMemoryResult = await translateWithMyMemory(cleaned, myMemoryPair);
        if (myMemoryResult) return { text: myMemoryResult, provider: 'mymemory' };
      } catch {
        // No translation provider succeeded
      }
      return null;
    })();

    let dictData: EnglishLookupResult = EMPTY_DICT;
    if (direction === 'en-pt') {
      const [tr, d] = await Promise.all([
        translatePromise,
        isPhrase ? Promise.resolve(EMPTY_DICT) : fetchEnglishDefinition(cleaned),
      ]);
      translationData = tr;
      dictData = d;
    } else {
      translationData = await translatePromise;
      if (translationData && !/\s/.test(translationData.text.trim())) {
        dictData = await fetchEnglishDefinition(translationData.text.trim());
      }
    }

    if (!translationData) {
      return NextResponse.json(
        { error: 'Translation service temporarily unavailable.' },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    const provider = dictData.dictProvider
      ? `${translationData.provider}+${dictData.dictProvider}`
      : translationData.provider;

    try {
      await supabase.from('translation_cache').upsert(
        {
          cache_key: cacheKey,
          source_text: cleaned,
          is_phrase: isPhrase,
          translation_pt: translationData.text,
          definition_en: dictData.definitionEn,
          phonetic: dictData.phonetic,
          part_of_speech: dictData.partOfSpeech,
          examples: dictData.examples,
          provider,
        },
        { onConflict: 'cache_key' }
      );
    } catch (err) {
      console.warn('Translation cache write failed:', err);
    }

    const result: TranslationResult = {
      term: cleaned,
      normalizedTerm,
      isPhrase,
      direction,
      sourceLang,
      targetLang,
      translatedText: translationData.text,
      translationPt: translationData.text,
      definitionEn: dictData.definitionEn,
      phonetic: dictData.phonetic,
      partOfSpeech: dictData.partOfSpeech,
      examples: dictData.examples,
      provider,
      cached: false,
    };

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('Translate API error:', err);
    return NextResponse.json(
      { error: 'Invalid request.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
