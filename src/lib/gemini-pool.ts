export const DEFAULT_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
];

const MODEL_NAME_RE = /^[a-z0-9][a-z0-9._-]{1,80}$/i;

/**
 * Parse a comma-separated GEMINI_MODELS env value into a deduplicated, safe list.
 * Falls back to DEFAULT_GEMINI_MODELS when unset or empty.
 */
export function parseGeminiModelPool(raw?: string | null): string[] {
  const source = (raw ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && MODEL_NAME_RE.test(m));

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const model of source) {
    const key = model.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(model);
  }

  return unique.length > 0 ? unique : [...DEFAULT_GEMINI_MODELS];
}

export function shouldFallbackOnStatus(status: number): boolean {
  // Retry next model on rate limits, missing/deprecated models, or server errors
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

export interface GeminiPoolResult<T> {
  value: T;
  model: string;
}

/**
 * Execute an operation across a pool of Gemini model IDs in priority order,
 * automatically falling back on 429, 404 (deprecated/unavailable), 5xx, or network/timeout errors.
 */
export async function runWithGeminiPool<T>(
  models: string[],
  runner: (model: string) => Promise<{ ok: true; value: T } | { ok: false; status?: number; reason?: string }>,
  onAttemptFailure?: (info: { model: string; status?: number; reason?: string }) => void
): Promise<GeminiPoolResult<T> | null> {
  for (const model of models) {
    try {
      const outcome = await runner(model);
      if (outcome.ok) {
        return { value: outcome.value, model };
      }

      onAttemptFailure?.({ model, status: outcome.status, reason: outcome.reason });

      // Stop early only on hard auth/client errors that affect every model equally (401/403)
      if (outcome.status === 401 || outcome.status === 403) {
        return null;
      }

      if (outcome.status !== undefined && !shouldFallbackOnStatus(outcome.status)) {
        continue;
      }
    } catch (err) {
      const reason = err instanceof Error ? err.name || 'network_error' : 'network_error';
      onAttemptFailure?.({ model, reason });
    }
  }
  return null;
}
