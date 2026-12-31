import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function buildAllowedHosts(): Set<string> {
  const hosts = new Set<string>([
    'books-reader-nu.vercel.app',
    'localhost:3000',
    '127.0.0.1:3000',
  ]);
  if (process.env.VERCEL_URL) hosts.add(process.env.VERCEL_URL);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    hosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }
  return hosts;
}

function isOriginAllowed(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // Non-browser clients / same-origin
  try {
    const parsed = new URL(origin);
    return buildAllowedHosts().has(parsed.host);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!isOriginAllowed(req)) {
    return NextResponse.json(
      { error: 'Forbidden origin.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json(
      { error: 'Server auth configuration error.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) {
      return NextResponse.json(
        { error: 'Payload too large.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const forwarded = req.headers.get('x-forwarded-for');
  const clientIp =
    req.headers.get('x-real-ip') ??
    (forwarded ? forwarded.split(',')[0].trim() : 'unknown');

  try {
    const upstream = await fetch(`${supabaseUrl}/functions/v1/invite-signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        'x-client-ip': clientIp.slice(0, 64),
      },
      body: JSON.stringify({
        name: body.name,
        email: body.email,
        password: body.password,
        masterKey: body.masterKey,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await upstream.json()) as Record<string, unknown>;
    return NextResponse.json(data, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { error: 'Signup service temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
