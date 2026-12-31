# Roadmap

Planned improvements for **Index**, focused first on maintainability, reliability, and core reading polish before expanding the feature set.

---

## Next Week — Engineering & Core Polish

### 1. Break Up the Reader Monolith
- [x] Decompose `src/components/ReaderView.tsx` into focused modules:
  - `src/hooks/usePageAudio.ts` (sentence-chunked TTS, rate/voice handling, progress)
  - `src/hooks/useBookSearch.ts` (debounced full-book search state and navigation)
  - `src/hooks/useReadingActivity.ts` (page/chapter/time tracking, retryable flush)
  - `src/components/reader/ReaderToolbar.tsx` and `src/components/reader/ReaderFooter.tsx`
  - `src/components/reader/ReaderDrawers.tsx` (TOC, Reading Studio, Search, Book Vocabulary)
  - `src/components/reader/ReaderTtsBar.tsx` (floating TTS bar + voice guidance)
- [x] Surface subtle sync feedback (`Sync pending / retry`) instead of swallowing save errors silently in progress and reading-session updates.

### 2. Automated Tests & CI Pipeline
- [x] Add unit tests (Vitest) for pure logic:
  - `export-csv.ts` (RFC-4180 quoting & formula-injection neutralization)
  - `srs.ts` (interval progression & due-date checks)
  - `selection.ts` (`splitIntoSpeechChunks`, `scoreVoice`, term cleanup)
  - `epub.ts` (`detectBookLanguage`, path resolution)
  - `gemini-pool.ts` (`parseGeminiModelPool`, fallback chain & early auth stop)
- [x] Add a minimal smoke/E2E test suite (Playwright) covering login gate, `/stats`, `/vocabulary`, auth tabs, and overflow checks at `1280×800` and `390×844`.
- [x] Set up a GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `lint`, `typecheck`, unit tests, `build`, and Playwright smoke tests on every push and PR.
- [x] Add a lightweight scheduled keep-alive check (`.github/workflows/supabase-keepalive.yml`) so the Supabase Free project does not pause after 7 days of inactivity.

### 3. Free AI API Keys & Gemini Model Pool
- [x] Replace the hardcoded `gemini-2.5-flash` model in `src/app/api/explain/route.ts` with a configurable **Gemini model pool** (`GEMINI_MODELS`, comma-separated list) using a single `GEMINI_API_KEY`.
- [x] Try each Gemini model in order and automatically fall back to the next on `429`, `5xx`, timeout, or deprecated/unavailable model errors.
- [x] Return which model responded (without exposing secrets) and log failures cleanly for debugging.
- [ ] Keep optional Groq / OpenRouter support only if a second provider is ever needed later.
- [x] Document setup clearly without exposing keys in git or logs.

### 4. Reader Voice & Audio Experience
- [x] Improve in-app guidance for unlocking better local/browser voices (macOS *Enhanced/Premium* downloads and Edge *Natural* voices), noting that browsers cannot install OS voices automatically.
- [ ] Evaluate optional external cloud TTS only if consistent cross-device voice quality becomes a priority.

### 5. Open Book Mode Page-Turn & Touch Polish
- [x] Refine Open Book two-page spread transitions (smoother non-remounting page turn veil, spine lighting contrast across `Paper`, `Sepia`, and `Night`).
- [x] Add horizontal **touch/swipe gestures** on mobile and tablet to turn pages naturally.
- [x] Replace condensed `Free classics` excerpts with full public-domain **Project Gutenberg** integration via the official **OPDS search feed** (`en` / `pt` search and filtering):
  - Proxy search and `.epub` downloads through a server-side Vercel route (`/api/catalog`) to avoid CORS and keep strict CSP (`connect-src 'self' https://*.supabase.co`).
  - Prevent **SSRF** by accepting only a numeric `gutenberg_id` and building URLs server-side against an allowlist (`www.gutenberg.org`) with manual redirect verification and ZIP magic-byte checks.
  - Reuse the existing safe EPUB import pipeline (`parseEpubMetadata`, zip-bomb guard, `DOMPurify`, private `covers`/`epubs` buckets) with short search caching and offline built-in excerpts fallback.

---

## Up Next — Physical Book Feel & 5 New Features

### Physical Page-Turn Experience (High Priority)
- [ ] **Real physical book page-curl in Open Book mode:** the CSS multi-column `translate3d` slide + overlay leaf does **not** feel like turning a real paper page. Redesign the Open Book spread to render discrete front/back page surfaces with genuine physical page-turn mechanics:
  - Evaluate a dedicated page-curl engine (e.g., `page-flip` / `react-pageflip`) or build a custom DOM snapshot + 3D folded-sheet renderer that carries the **actual live text** on both faces of the turning page.
  - Support corner-drag / grab-to-flip gestures on desktop mouse and touch, curved spine shadow across the underlying spread, subtle page-stack edge thickness, and smooth forward/backward flipping across `Paper`, `Sepia`, and `Night` themes.
  - Preserve click-to-lookup, phrase selection, saved-word highlights, keyboard navigation (`←`/`→`), and exact page resume.

### 5 Planned Features
- [ ] **1. Highlights, Margin Notes & Quote Cards:** select and save memorable passages with optional personal notes, browse them per book or in a dedicated Quotes view, and export clean minimalist quote cards (image/markdown) without breaking the quiet editorial aesthetic.
- [ ] **2. Pre-Chapter Warm-Up:** before opening a new chapter, offer an optional 60-second warm-up reviewing up to 5 previously saved `Learning`/`Reviewing` words from that same book to prime comprehension.
- [ ] **3. Word Recurrence Cues:** detect when a saved word reappears later in the book and show a subtle inline cue (and optional mastery bump) so repeated literary encounters reinforce memory naturally.
- [ ] **4. Author / Book Linguistic Profile:** cross `vocab_entries` density per chapter, reading time, and personal star ratings in `/stats` to reveal which authors challenge your English the most—and which ones flow effortlessly.
- [ ] **5. Reading Goals & Offline PWA Sync Queue:** set a light daily/weekly reading goal (pages or minutes) on `/stats`, cache active chapters locally for offline reading (flights/commutes), and queue progress + saved words to sync automatically once back online.

---

## Later — Infrastructure

- [ ] **Persistent Rate Limiting:** move serverless in-memory rate limits to Redis/Upstash if the app opens to a larger audience.
