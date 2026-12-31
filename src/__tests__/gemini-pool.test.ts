import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GEMINI_MODELS,
  parseGeminiModelPool,
  runWithGeminiPool,
} from '@/lib/gemini-pool';

describe('gemini-pool', () => {
  it('falls back to default pool when env value is empty or invalid', () => {
    expect(parseGeminiModelPool('')).toEqual(DEFAULT_GEMINI_MODELS);
    expect(parseGeminiModelPool('bad model!, ../../etc')).toEqual(DEFAULT_GEMINI_MODELS);
  });

  it('parses, trims, and deduplicates configured models', () => {
    expect(
      parseGeminiModelPool(' gemini-3-flash , gemini-2.5-flash-lite, GEMINI-3-FLASH ')
    ).toEqual(['gemini-3-flash', 'gemini-2.5-flash-lite']);
  });

  it('falls back on 429, 404, 5xx, and thrown network errors', async () => {
    const tried: string[] = [];
    const result = await runWithGeminiPool(
      ['m1', 'm2', 'm3', 'm4'],
      async (model) => {
        tried.push(model);
        if (model === 'm1') return { ok: false, status: 429 };
        if (model === 'm2') return { ok: false, status: 404 };
        if (model === 'm3') throw new Error('TimeoutError');
        return { ok: true, value: 'ok-response' };
      }
    );
    expect(tried).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(result).toEqual({ model: 'm4', value: 'ok-response' });
  });

  it('stops early on 401/403 authentication errors', async () => {
    const tried: string[] = [];
    const failures: Array<{ model: string; status?: number }> = [];
    const result = await runWithGeminiPool(
      ['m1', 'm2'],
      async (model) => {
        tried.push(model);
        return { ok: false, status: 403 };
      },
      (info) => failures.push(info)
    );
    expect(tried).toEqual(['m1']);
    expect(failures).toEqual([{ model: 'm1', status: 403, reason: undefined }]);
    expect(result).toBeNull();
  });

  it('continues across 500/503/empty responses and reports null if entire pool fails', async () => {
    const failures: string[] = [];
    const result = await runWithGeminiPool(
      ['m1', 'm2', 'm3'],
      async (model) => {
        if (model === 'm1') return { ok: false, status: 500 };
        if (model === 'm2') return { ok: false, status: 503 };
        return { ok: false, reason: 'empty_response' };
      },
      (info) => failures.push(info.model)
    );
    expect(failures).toEqual(['m1', 'm2', 'm3']);
    expect(result).toBeNull();
  });
});
