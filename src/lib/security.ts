export function buildAllowedHosts(env: Record<string, string | undefined> = process.env): Set<string> {
  const hosts = new Set<string>([
    'books-reader-nu.vercel.app',
    'localhost:3000',
    '127.0.0.1:3000',
  ]);
  if (env.VERCEL_URL) hosts.add(env.VERCEL_URL);
  if (env.VERCEL_PROJECT_PRODUCTION_URL) {
    hosts.add(env.VERCEL_PROJECT_PRODUCTION_URL);
  }
  return hosts;
}

export function isOriginHeaderAllowed(
  origin: string | null,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return buildAllowedHosts(env).has(parsed.host);
  } catch {
    return false;
  }
}

export function isAllowedGutenbergHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'www.gutenberg.org' || h === 'gutenberg.org' || h.endsWith('.gutenberg.org');
}

export function isValidGutenbergId(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 999999
  );
}

export function hasZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}
