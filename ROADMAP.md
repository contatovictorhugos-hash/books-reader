# Roadmap

Planned improvements for **Index**, focused first on maintainability, reliability, and core reading polish before expanding the feature set.

---

## Next Week — Engineering & Core Polish

### 1. Break Up the Reader Monolith
- [ ] Decompose `src/components/ReaderView.tsx` into focused modules:
  - `usePageAudio` (sentence-chunked TTS, rate/voice handling, progress)
  - `useBookSearch` (debounced full-book search state and navigation)
  - `useReadingActivity` (page/chapter/time tracking, retryable flush)
  - `ReaderToolbar` and `ReaderFooter`
  - `ReaderDrawers` (TOC, Reading Studio, Search, Book Vocabulary)
- [ ] Surface subtle sync feedback (`Sync pending / retry`) instead of swallowing save errors silently in progress and reading-session updates.

### 2. Automated Tests & CI Pipeline
- [ ] Add unit tests (Vitest) for pure logic:
  - `export-csv.ts` (RFC-4180 quoting & formula-injection neutralization)
  - `srs.ts` (interval progression & due-date checks)
  - `selection.ts` (`splitIntoSpeechChunks`, `scoreVoice`, term cleanup)
  - `epub.ts` (`detectBookLanguage`, path resolution)
- [ ] Add a minimal smoke/E2E test suite (Playwright) covering login gate, Library filters, `/stats`, `/vocabulary` Context Quiz, and pagination overflow at `1280×800` and `390×844`.
- [ ] Set up a GitHub Actions CI workflow running `npm run lint`, typecheck, unit tests, and `npm run build` on every push and PR.
- [ ] Add a lightweight scheduled keep-alive check so the Supabase Free project does not pause after 7 days of inactivity.

### 3. Free AI API Keys & Model Fallback Pool
- [ ] Replace the hardcoded `gemini-2.5-flash` model in `src/app/api/explain/route.ts` with a configurable **model pool** (`AI_MODEL_POOL` / `GEMINI_MODEL`) that automatically falls back to the next provider/model on `429`, `5xx`, timeout, or deprecation errors.
- [ ] Support OpenAI-compatible free-tier providers (**Groq** / **OpenRouter**) alongside **Google AI Studio (Gemini)** inside the same fallback chain, skipping any provider without an API key configured.
- [ ] Track the responding provider/model in the JSON response (without exposing secrets) and log failures cleanly for debugging.
- [ ] Document setup clearly without exposing keys in git or logs.

### 4. Reader Voice & Audio Experience
- [ ] Improve in-app guidance for unlocking better local/browser voices (macOS *Enhanced/Premium* downloads and Edge *Natural* voices), noting that browsers cannot install OS voices automatically.
- [ ] Evaluate optional external cloud TTS only if consistent cross-device voice quality becomes a priority.

### 5. Open Book Mode Page-Turn & Touch Polish
- [ ] Refine Open Book two-page spread transitions (smoother page flip/crossfade, spine lighting contrast across `Paper`, `Sepia`, and `Night`).
- [ ] Add horizontal **touch/swipe gestures** on mobile and tablet to turn pages naturally.
- [ ] Replace condensed `Free classics` excerpts with full public-domain **Project Gutenberg** integration via the **Gutendex API** (`en` / `pt` search and filtering):
  - Proxy search and `.epub` downloads through a server-side Vercel route (`/api/catalog`) to avoid CORS and keep strict CSP (`connect-src 'self' https://*.supabase.co`).
  - Prevent **SSRF** by accepting only a numeric `gutenberg_id` and building URLs server-side against an allowlist (`www.gutenberg.org`).
  - Store raster covers in the private `covers` bucket (or use the typographic fallback) to stay compatible with `img-src`.
  - Reuse the existing safe EPUB import pipeline (`parseEpubMetadata`, zip-bomb guard, `DOMPurify`) with short search caching and graceful fallback for Gutendex slowness/downtime.

---

## Later — Product Differentiators

- [ ] **Author / Book Linguistic Profile:** cross `vocab_entries` density per chapter with personal star ratings to measure reading friction by author.
- [ ] **Pre-Chapter Warm-Up:** optional 60-second review of 5 saved words from the current book before starting the next chapter.
- [ ] **Word Recurrence Cues:** discreet notice when a previously saved word reappears later in the same book.
- [ ] **Persistent Rate Limiting:** move serverless in-memory rate limits to Redis/Upstash if the app opens to a larger audience.
