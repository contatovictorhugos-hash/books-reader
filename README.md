# Index

A minimalist, invite-only `.epub` reading room designed for active English and Portuguese reading—combining a quiet editorial interface with instant lookup, contextual quizzes, spaced repetition, and personal reading metrics.

---

## Goals

- **Frictionless immersion:** Read EPUB 2 & 3 books in the browser with real pagination and a calm paper-inspired layout.
- **Active vocabulary acquisition:** Look up any word or phrase in context without leaving the page, hear pronunciation, and save terms alongside the exact sentence where they appeared.
- **Long-term retention:** Reinforce saved words and phrasal verbs through spaced repetition flashcards and fill-in-the-blank (*Cloze*) context quizzes.
- **Privacy by default:** Every library, reading session, note, and vocabulary entry is isolated per authenticated user.

---

## Key Features

- **Library & Bookshelf**
  - Illustrated vertical wooden bookshelf + Kindle-style cover grid.
  - Drag-and-drop `.epub` upload (EPUB 2 & 3, sanitized client-side) plus **Project Gutenberg** public-domain search/import (`EN`/`PT`) via `/api/catalog` with offline starter excerpts as fallback.
  - Reading status (`Want to read`, `Reading`, `Finished`), 1–5 star ratings, short reviews, search, filters, sorting, and per-book vocabulary density.
  - Export library to **Goodreads (.csv)** and vocabulary to **Anki / CSV** with formula-injection neutralization.
- **Paginated Reader (`/read/[id]`)**
  - Real CSS multi-column pagination with **Kindle (1 page)** and **Open Book (2-page spread)** modes (automatic 1-page fallback on narrow screens).
  - Warm paper (`Paper`), `Sepia`, and `Night` themes with adjustable font family, size, line height, and column width.
  - Auto-detection of book language (`EN` / `PT`) with manual override and bidirectional lookup (`EN → PT` and `PT → EN`).
  - Full-book search (`/`), Table of Contents (`T`), Focus Mode (`F`), keyboard navigation (`←`/`→`, `Space`, `[`/`]`), and subtle inline highlights for saved words.
  - Sentence-chunked page audio (Web Speech API) with play/pause/stop, speed control (`0.75x`, `1x`, `1.25x`), and ranked browser voice picker.
  - End-of-book rating prompt when reaching the final page.
- **Vocabulary Studio (`/vocabulary`)**
  - **Notebook:** search and filter by mastery (`Learning`, `Reviewing`, `Mastered`), book, and entry kind (**Words** vs. **Phrases & Phrasal Verbs**) with one-click reclassification.
  - **Flashcards:** simple SRS review queue prioritizing due cards today.
  - **Context Quiz:** *Cloze* training using original book sentences with multiple-choice or typed answers, audio feedback, and automatic SRS updates.
- **Reading Metrics (`/stats`)**
  - Current and best reading streak, 30-day activity heatmap, monthly pages/chapters/estimated time, mastery evolution, and per-book vocabulary density ranking.

---

## How to Use

### For Readers
1. **Sign in / Create account:** Open the app and sign in with email and password. New accounts require a valid invite key configured by the instance administrator.
2. **Add a book:** Click **Add EPUB** to upload a local `.epub` file (up to 50 MB), or choose a short story under **Free classics**.
3. **Read & learn:**
   - Click any single word or drag across a short phrase/phrasal verb to view its translation, English definition (for single words), pronunciation, optional AI context note, and **Save to notebook**.
   - Use `←`/`→` or `Space` to turn pages, `[`/`]` (or `Shift+←`/`Shift+→`) to switch chapters, `/` to search inside the book, `T` for Table of Contents, `F` for Focus Mode, and the headphones icon to listen to the current page.
4. **Review & track:**
   - Visit **Vocabulary** to review due SRS flashcards or practice in **Context Quiz**.
   - Visit **Stats** to monitor reading consistency, volume, and vocabulary density—or export your data via **Export**.

### Local Development
```bash
npm install
npm run dev
```

Create a `.env.local` file using only your own environment values:

```env
NEXT_PUBLIC_SUPABASE_URL=<your-supabase-project-url>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>

# Optional — enables "Explain in context" AI notes
GEMINI_API_KEY=<optional-gemini-api-key>
# Optional comma-separated fallback model pool (tried in order)
GEMINI_MODELS=gemini-2.5-flash,gemini-2.5-flash-lite,gemini-2.0-flash,gemini-2.0-flash-lite
OPENAI_API_KEY=<optional-openai-api-key>
```

> Never commit `.env.local`, service-role keys, or invite keys to version control.

Available scripts:
- `npm run dev` — start local Next.js dev server.
- `npm run lint` — run ESLint checks.
- `npm run typecheck` — run strict TypeScript check (`tsc --noEmit`).
- `npm test` — run Vitest unit tests.
- `npm run test:e2e` — run Playwright smoke tests (`desktop` and `mobile`).
- `npm run build` — verify TypeScript compilation and production bundle.
- `npm run start` — serve the production build locally.

---

## Architecture

```mermaid
flowchart LR
  U["Browser Client<br/>Next.js App Router + React 19"]
  EPUB["Client-Side EPUB Engine<br/>JSZip + DOMPurify"]
  API["Next.js API Routes<br/>/api/translate, /api/explain, /api/catalog, /api/auth/signup"]
  SB_AUTH["Supabase Auth + Edge Function<br/>(invite-only signup trigger)"]
  SB_DB["Supabase Postgres<br/>(RLS by auth.uid())"]
  SB_ST["Supabase Storage<br/>(private epubs & covers buckets)"]
  EXT["External Providers<br/>Translation, Dictionary & Optional LLM"]

  U --> EPUB
  U -->|"JWT + HTTPS"| API
  U -->|"RLS-scoped queries"| SB_DB
  U -->|"Signed URLs"| SB_ST
  API -->|"Invite validation"| SB_AUTH
  API -->|"Cached lookups"| SB_DB
  API --> EXT
```

### Stack
- **Frontend:** Next.js `16` (App Router, Turbopack), React `19`, TypeScript `5`, Tailwind CSS `4`, `lucide-react`.
- **EPUB Processing:** `jszip` + `dompurify` executed entirely in the browser with archive entry/size limits and strict HTML/SVG sanitization.
- **Backend & Data:** Supabase (Auth, Postgres with Row-Level Security, private Storage buckets, and Edge Function for invite-only registration).
- **Hosting:** Vercel (with Node.js API routes and strict security headers).

### Database Overview (Migrations `001`–`010`)
- `profiles` — per-user display name and avatar color (`auth.uid() = id`).
- `books` — metadata, TOC, language, progress, status, rating, review, and storage paths (`auth.uid() = user_id`).
- `vocab_entries` — saved terms, translations, definitions, context sentences, entry kind (`word`/`phrase`), and SRS scheduling fields (`auth.uid() = user_id` + `book_id` ownership check).
- `reading_sessions` — daily per-book pages, chapters, and reading time updated via clamped RPC `log_reading_activity` (`auth.uid() = user_id` + `book_id` ownership check).
- `reader_preferences` — theme, reading mode, typography, and layout preferences (`auth.uid() = user_id`).
- `translation_cache` — shared lookup cache for authenticated users with length checks and safe definition healing.
- Private internal tables with RLS enabled and zero public policies manage invite validation, short-lived signup nonces, and rate limiting.

### Security Posture
- Invite-only account creation enforced both in the signup flow and at the database trigger level on `auth.users`.
- Strict `auth.uid()` RLS isolation across user tables and private Storage buckets (`<user_id>/...` path scoping, signed cover URLs, raster-only covers).
- API routes enforce exact `Origin` allowlists, JWT authentication, raw body size limits, rate limiting, and `Cache-Control: no-store`.
- Hardened HTTP response headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`).
- Client-side EPUB sanitization (`DOMPurify` + zip entry/uncompressed size guards), delimited untrusted inputs in AI prompts, and RFC-4180 CSV export with formula-injection protection.

---

## Roadmap

See [ROADMAP.md](./ROADMAP.md) for planned refactoring, automated testing, AI provider upgrades, and UX improvements.
