import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient } from '@/lib/supabase';
import type { TranslationResult } from '@/types/reader';

export const runtime = 'nodejs';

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

async function translateWithGoogle(text: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt-BR&dt=t&q=${encodeURIComponent(
    text
  )}`;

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

async function translateWithMyMemory(text: string): Promise<string | null> {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    text
  )}&langpair=en|pt-BR`;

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

  // 1. Try dictionaryapi.dev across exact form and common English stems
  for (const candidate of candidates) {
    const hit = await lookupDictionaryApi(candidate);
    if (hit) return hit;
  }

  // 2. Fallback to Wiktionary REST API for broader coverage & reliability
  for (const candidate of candidates) {
    const hit = await lookupWiktionary(candidate);
    if (hit) return hit;
  }

  return EMPTY_DICT;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { text?: unknown };
    const rawText = typeof body.text === 'string' ? body.text : '';
    const cleaned = rawText.replace(/\s+/g, ' ').trim();

    if (!cleaned || cleaned.length > 200) {
      return NextResponse.json(
        { error: 'Please provide text between 1 and 200 characters.' },
        { status: 400 }
      );
    }

    const normalizedTerm = cleaned.toLowerCase();
    const isPhrase = /\s/.test(normalizedTerm);
    const cacheKey = `en:pt-BR:${normalizedTerm}`;

    const supabase = getSupabaseClient();

    // 1. Check Supabase cache (with cache healing if a single word lacks definition_en)
    try {
      const { data: cached } = await supabase
        .from('translation_cache')
        .select('*')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (cached) {
        let definitionEn: string | null = cached.definition_en ?? null;
        let phonetic: string | null = cached.phonetic ?? null;
        let partOfSpeech: string | null = cached.part_of_speech ?? null;
        let examples: string[] = Array.isArray(cached.examples) ? cached.examples : [];
        let provider: string = cached.provider ?? 'google';

        // Heal cache when English dictionary data was previously missing
        if (!isPhrase && !definitionEn) {
          const dict = await fetchEnglishDefinition(cleaned);
          if (dict.definitionEn) {
            definitionEn = dict.definitionEn;
            phonetic = phonetic ?? dict.phonetic;
            partOfSpeech = partOfSpeech ?? dict.partOfSpeech;
            examples = examples.length > 0 ? examples : dict.examples;
            provider = dict.dictProvider ? `${provider.split('+')[0]}+${dict.dictProvider}` : provider;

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
          translationPt: cached.translation_pt,
          definitionEn,
          phonetic,
          partOfSpeech,
          examples,
          provider,
          cached: true,
        };
        return NextResponse.json(result);
      }
    } catch (err) {
      console.warn('Translation cache read failed:', err);
    }

    // 2. Fetch translation and (for single words) English definition in parallel
    const translationPromise = (async () => {
      try {
        const googleResult = await translateWithGoogle(cleaned);
        if (googleResult) return { text: googleResult, provider: 'google' };
      } catch {
        // Fallback below
      }
      try {
        const myMemoryResult = await translateWithMyMemory(cleaned);
        if (myMemoryResult) return { text: myMemoryResult, provider: 'mymemory' };
      } catch {
        // No translation provider succeeded
      }
      return null;
    })();

    const dictPromise = isPhrase
      ? Promise.resolve(EMPTY_DICT)
      : fetchEnglishDefinition(cleaned);

    const [translationData, dictData] = await Promise.all([translationPromise, dictPromise]);

    if (!translationData) {
      return NextResponse.json(
        { error: 'Translation service temporarily unavailable.' },
        { status: 502 }
      );
    }

    const provider = dictData.dictProvider
      ? `${translationData.provider}+${dictData.dictProvider}`
      : translationData.provider;

    // 3. Persist to Supabase cache (best effort)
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
      translationPt: translationData.text,
      definitionEn: dictData.definitionEn,
      phonetic: dictData.phonetic,
      partOfSpeech: dictData.partOfSpeech,
      examples: dictData.examples,
      provider,
      cached: false,
    };

    return NextResponse.json(result);
  } catch (err) {
    console.error('Translate API error:', err);
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
}
