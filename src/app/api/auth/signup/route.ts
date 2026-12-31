import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    return NextResponse.json(
      { error: 'Server auth configuration error.' },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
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
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await upstream.json()) as Record<string, unknown>;
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json(
      { error: 'Signup service temporarily unavailable.' },
      { status: 502 }
    );
  }
}
