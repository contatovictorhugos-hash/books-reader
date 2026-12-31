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

async function translateWithGoogle(text: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt-BR&dt=t&q=${encodeURIComponent(
    text
  )}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; FolioReader/1.0)',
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

  const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    responseData?: { translatedText?: string };
  };
  const translated = data?.responseData?.translatedText?.trim();
  return translated || null;
}

async function fetchEnglishDefinition(word: string): Promise<{
  definitionEn: string | null;
  phonetic: string | null;
  partOfSpeech: string | null;
  examples: string[];
}> {
  try {
    const cleanWord = word.replace(/[’']/g, "'").toLowerCase();
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) {
      return { definitionEn: null, phonetic: null, partOfSpeech: null, examples: [] };
    }

    const entries = (await res.json()) as DictEntry[];
    const first = Array.isArray(entries) ? entries[0] : undefined;
    if (!first) {
      return { definitionEn: null, phonetic: null, partOfSpeech: null, examples: [] };
    }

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

    return { definitionEn, phonetic, partOfSpeech, examples };
  } catch {
    return { definitionEn: null, phonetic: null, partOfSpeech: null, examples: [] };
  }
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

    // 1. Check cache in Supabase
    try {
      const { data: cached } = await supabase
        .from('translation_cache')
        .select('*')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (cached) {
        const result: TranslationResult = {
          term: cleaned,
          normalizedTerm,
          isPhrase: Boolean(cached.is_phrase),
          translationPt: cached.translation_pt,
          definitionEn: cached.definition_en ?? null,
          phonetic: cached.phonetic ?? null,
          partOfSpeech: cached.part_of_speech ?? null,
          examples: Array.isArray(cached.examples) ? cached.examples : [],
          provider: cached.provider,
          cached: true,
        };
        return NextResponse.json(result);
      }
    } catch (err) {
      console.warn('Translation cache read failed:', err);
    }

    // 2. Fetch translation and (for single words) English dictionary in parallel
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
        // No provider succeeded
      }
      return null;
    })();

    const dictPromise = isPhrase
      ? Promise.resolve({
          definitionEn: null,
          phonetic: null,
          partOfSpeech: null,
          examples: [] as string[],
        })
      : fetchEnglishDefinition(cleaned);

    const [translationData, dictData] = await Promise.all([translationPromise, dictPromise]);

    if (!translationData) {
      return NextResponse.json(
        { error: 'Translation service temporarily unavailable.' },
        { status: 502 }
      );
    }

    const provider = dictData.definitionEn
      ? `${translationData.provider}+dictionaryapi`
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
