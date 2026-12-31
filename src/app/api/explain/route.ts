import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient } from '@/lib/supabase';
import type { ContextExplanationResult } from '@/types/reader';

export const runtime = 'nodejs';

// Simple per-user sliding-window rate limit (20 requests / 60s)
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const buckets = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const recent = (buckets.get(userId) ?? []).filter((t) => t > cutoff);
  if (recent.length >= MAX_REQUESTS) {
    buckets.set(userId, recent);
    return true;
  }
  recent.push(now);
  buckets.set(userId, recent);
  return false;
}

function buildPrompt(
  term: string,
  context: string,
  bookLanguage: 'en' | 'pt',
  translation: string
): string {
  const direction =
    bookLanguage === 'pt'
      ? 'O livro está em português e o leitor quer aprender como expressar isso naturalmente em inglês.'
      : 'O livro está em inglês e o leitor é falante nativo de português estudando inglês.';

  return [
    'Você é um tutor objetivo de inglês literário.',
    direction,
    `Termo/expressão: "${term}"`,
    translation ? `Tradução direta: "${translation}"` : '',
    context ? `Trecho do livro: "${context}"` : '',
    'Responda APENAS em JSON válido com as chaves:',
    '- "explanation": explicação curta e clara em português brasileiro (2 a 3 frases, sem itálico, sem markdown) sobre o sentido exato neste contexto (mencione nuance, tom ou se é phrasal verb/expressão idiomática quando aplicável).',
    '- "example": UMA frase curta e natural em inglês usando o termo (ou sua equivalência em inglês, caso o livro seja em português).',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseAiJson(raw: string): { explanation: string; example: string | null } | null {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    const parsed = JSON.parse(cleaned) as { explanation?: unknown; example?: unknown };
    if (typeof parsed.explanation === 'string' && parsed.explanation.trim()) {
      return {
        explanation: parsed.explanation.trim().slice(0, 600),
        example:
          typeof parsed.example === 'string' && parsed.example.trim()
            ? parsed.example.trim().slice(0, 260)
            : null,
      };
    }
  } catch {
    if (raw.trim()) {
      return { explanation: raw.trim().slice(0, 500), example: null };
    }
  }
  return null;
}

async function callGemini(prompt: string, apiKey: string) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 280,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  return text ? parseAiJson(text) : null;
}

async function callOpenAI(prompt: string, apiKey: string) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.3,
      max_tokens: 280,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  return text ? parseAiJson(text) : null;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Require valid Supabase Auth JWT
    const authHeader = req.headers.get('authorization') ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const accessToken = match?.[1]?.trim();

    if (!accessToken) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const baseClient = getSupabaseClient();
    const { data: userData, error: userErr } = await baseClient.auth.getUser(accessToken);
    if (userErr || !userData?.user) {
      return NextResponse.json(
        { error: 'Invalid or expired session.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (isRateLimited(userData.user.id)) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const body = parsed as Record<string, unknown>;
    const term = typeof body.term === 'string' ? body.term.replace(/\s+/g, ' ').trim() : '';
    const context =
      typeof body.context === 'string' ? body.context.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    const translation =
      typeof body.translation === 'string'
        ? body.translation.replace(/\s+/g, ' ').trim().slice(0, 200)
        : '';
    const bookLanguage: 'en' | 'pt' = body.bookLanguage === 'pt' ? 'pt' : 'en';

    if (!term || term.length > 200) {
      return NextResponse.json(
        { error: 'Please provide a valid term.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (!geminiKey && !openaiKey) {
      const fallback: ContextExplanationResult = {
        available: false,
        provider: 'fallback',
        explanation: translation
          ? `Neste trecho, “${term}” pode ser entendido como “${translation}”. Para explicações contextuais detalhadas com IA (phrasal verbs, nuances e exemplos extras), configure GEMINI_API_KEY ou OPENAI_API_KEY nas variáveis de ambiente da Vercel.`
          : 'Configure GEMINI_API_KEY ou OPENAI_API_KEY nas variáveis de ambiente da Vercel para ativar explicações contextuais com IA.',
        example: null,
      };
      return NextResponse.json(fallback, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const prompt = buildPrompt(term, context, bookLanguage, translation);

    if (geminiKey) {
      const hit = await callGemini(prompt, geminiKey);
      if (hit) {
        const res: ContextExplanationResult = {
          ...hit,
          available: true,
          provider: 'gemini',
        };
        return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
      }
    }

    if (openaiKey) {
      const hit = await callOpenAI(prompt, openaiKey);
      if (hit) {
        const res: ContextExplanationResult = {
          ...hit,
          available: true,
          provider: 'openai',
        };
        return NextResponse.json(res, { headers: { 'Cache-Control': 'no-store' } });
      }
    }

    const fallback: ContextExplanationResult = {
      available: false,
      provider: 'fallback',
      explanation: translation
        ? `Não foi possível consultar a IA agora. No trecho, “${term}” corresponde aproximadamente a “${translation}”.`
        : 'Não foi possível gerar a explicação contextual agora. Tente novamente em instantes.',
      example: null,
    };
    return NextResponse.json(fallback, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Invalid request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
