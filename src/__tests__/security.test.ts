import { describe, expect, it } from 'vitest';
import {
  buildAllowedHosts,
  hasZipMagicBytes,
  isAllowedGutenbergHost,
  isOriginHeaderAllowed,
  isValidGutenbergId,
} from '@/lib/security';

describe('security helpers', () => {
  it('allows exact production, localhost, and Vercel env hosts while blocking wildcards', () => {
    const env = {
      VERCEL_URL: 'preview-abc123.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'index.example.com',
    };
    const hosts = buildAllowedHosts(env);
    expect(hosts.has('books-reader-nu.vercel.app')).toBe(true);
    expect(hosts.has('preview-abc123.vercel.app')).toBe(true);
    expect(hosts.has('index.example.com')).toBe(true);

    expect(isOriginHeaderAllowed(null, env)).toBe(true);
    expect(isOriginHeaderAllowed('https://books-reader-nu.vercel.app', env)).toBe(true);
    expect(isOriginHeaderAllowed('http://localhost:3000', env)).toBe(true);
    expect(isOriginHeaderAllowed('https://preview-abc123.vercel.app', env)).toBe(true);

    // Must block arbitrary *.vercel.app or malformed origins
    expect(isOriginHeaderAllowed('https://untrusted-app.vercel.app', env)).toBe(false);
    expect(isOriginHeaderAllowed('https://books-reader-nu.vercel.app.evil.com', env)).toBe(false);
    expect(isOriginHeaderAllowed('not-a-valid-url', env)).toBe(false);
  });

  it('strictly validates Project Gutenberg redirect hosts against SSRF', () => {
    expect(isAllowedGutenbergHost('www.gutenberg.org')).toBe(true);
    expect(isAllowedGutenbergHost('gutenberg.org')).toBe(true);
    expect(isAllowedGutenbergHost('aleph.gutenberg.org')).toBe(true);
    expect(isAllowedGutenbergHost('gutenberg.org.evil.com')).toBe(false);
    expect(isAllowedGutenbergHost('169.254.169.254')).toBe(false);
    expect(isAllowedGutenbergHost('localhost')).toBe(false);
  });

  it('accepts only bounded positive integers for gutenbergId', () => {
    expect(isValidGutenbergId(1)).toBe(true);
    expect(isValidGutenbergId(1342)).toBe(true);
    expect(isValidGutenbergId(999999)).toBe(true);
    expect(isValidGutenbergId(0)).toBe(false);
    expect(isValidGutenbergId(-10)).toBe(false);
    expect(isValidGutenbergId(13.5)).toBe(false);
    expect(isValidGutenbergId(1000000)).toBe(false);
    expect(isValidGutenbergId('1342')).toBe(false);
    expect(isValidGutenbergId(null)).toBe(false);
  });

  it('verifies ZIP/EPUB magic bytes PK\\x03\\x04', () => {
    expect(hasZipMagicBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]))).toBe(true);
    expect(hasZipMagicBytes(new Uint8Array([0x3c, 0x68, 0x74, 0x6d]))).toBe(false); // <htm
    expect(hasZipMagicBytes(new Uint8Array([0x50, 0x4b]))).toBe(false); // too short
  });
});
