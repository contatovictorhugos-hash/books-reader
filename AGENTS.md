<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Index — Engineering, Architecture & Security Rules

This repository (`reader/`) hosts **Index**, an invite-only `.epub` reading and vocabulary platform (Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, Supabase Auth/Postgres/Storage, Vercel).

### 1. Security First (Mandatory Standard)

Security is a **first-class requirement**, not an afterthought. Every change touching auth, database schemas, storage, API routes, external fetches, EPUB parsing, AI prompts, or exports **must** follow these rules:

- **Zero Secrets in Code, Docs, or Git:** Never commit `.env*`, API keys, service-role keys, master invite keys, JWTs, Supabase project IDs, or personal emails in source files, tests, `README.md`, `ROADMAP.md`, or commit messages.
- **Strict Auth & Row-Level Security (RLS):**
  - Every user-owned table (`books`, `vocab_entries`, `reading_sessions`, `profiles`, `reader_preferences`) must enforce `auth.uid()` in **both** `USING` and `WITH CHECK` policies for `to authenticated`.
  - Any foreign-key reference to a book (`reading_sessions.book_id`, non-null `vocab_entries.book_id`) must verify ownership (`exists (select 1 from public.books b where b.id = book_id and b.user_id = auth.uid())`) to prevent cross-user IDOR/probing.
  - Keep internal auth tables (`app_secrets`, `pending_invites`, `signup_attempts`) with RLS enabled and **zero** public policies.
  - Storage buckets (`epubs`, `covers`) must remain **private** (`public = false`) with `<auth.uid()>/...` folder scoping, raster-only covers (no `image/svg+xml`), and short-lived signed URLs.
  - Keep RPC functions `security invoker` (unless strictly required otherwise), `set search_path = public`, clamp numeric inputs server-side, and `revoke all ... from public, anon`.
- **API Route Hardening (`src/app/api/*`):**
  - Enforce an **exact `Origin` allowlist** (production host, localhost, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`). Never allow wildcards like `.endsWith('.vercel.app')`.
  - Require a valid Supabase JWT (`Authorization: Bearer <token>`) verified via `auth.getUser(token)` on all protected endpoints (`/api/translate`, `/api/explain`, `/api/catalog`).
  - Enforce raw request-body size limits (`req.text()` cap), input validation/clamping, per-user rate limiting with memory pruning, and `Cache-Control: no-store` on **every** response (including errors).
- **SSRF, Upload & Sanitization:**
  - Never fetch client-supplied URLs from server routes. Use numeric/allowlisted IDs (e.g., `gutenbergId`), construct canonical `https://` URLs server-side, verify every redirect hop manually against an explicit host allowlist, cap response bytes, and validate magic bytes (e.g., `PK\x03\x04` for EPUB/ZIP).
  - Keep client-side EPUB parsing guarded against zip bombs (entry count & uncompressed size limits) and sanitize all chapter HTML strictly with `DOMPurify` (forbid `script`, `style`, `iframe`, `object`, `embed`, `form`, SVG mutation tags, and event-handler attributes).
- **AI Prompt Injection & Export Safety:**
  - Isolate untrusted user/book text inside explicit delimiters (e.g., `<untrusted_data>…</untrusted_data>` JSON payload) in LLM prompts and never expose secrets or raw provider errors.
  - Neutralize **CSV Formula Injection** on all exported cells (`=`, `+`, `-`, `@`, `\t`, `\r`, including after leading whitespace) and apply RFC-4180 quoting (`src/lib/export-csv.ts`).
- **Two-Round "Gato e Rato" Security Audit:**
  - For any meaningful feature, schema change, or new endpoint, run an active red-team/blue-team pass: (1) inspect RLS/policies, advisors (`supabase_mcp:get_advisors`), API guards, headers, and `npm audit --omit=dev`; (2) fix every finding and re-test adversarially (cross-user IDOR, invalid origins, unauthenticated calls, malformed payloads). Clean up any disposable test accounts immediately and **never** touch pre-existing real user accounts or books.
- **HTTP Security Headers & Free-Tier Discipline:**
  - Keep `poweredByHeader: false`, `CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy` intact in `next.config.ts`. Prefer free-tier-compatible security controls and explicitly flag any paid-only gaps (e.g., Supabase *Leaked Password Protection*).

### 2. Development & Git Workflow

- **Atomic Conventional Commits:** Commit cohesive changes separately (`feat(...)`, `fix(...)`, `refactor(...)`, `test(...)`, `docs(...)`, `fix(security): ...`) and keep the tree clean.
- **Always Verify Before Pushing:** Run `npm run lint`, `npm run typecheck`, `npm test` (Vitest), and `npm run build`. Check that Tailwind CSS v4 utilities are emitted in `.next/static/chunks/*.css`.
- **Keep `turbopack.rules` Intact:** **Never** remove `turbopack.rules["*.css"]` (`@tailwindcss/turbopack`) from `next.config.ts` or Tailwind utility classes will vanish in production.
- **React 19 / ESLint Compliance:** Avoid synchronous `setState` inside `useEffect` and never read `ref.current` during render.
- **Modular Architecture:** Keep `ReaderView.tsx` thin by delegating state/logic to hooks under `src/hooks/` and focused UI components under `src/components/reader/`. Surface sync failures visibly (`Sync pending / Retry`) instead of swallowing errors silently.

### 3. Product & UI Standards

- **Editorial Minimalism:** Warm paper aesthetic (`Paper`, `Sepia`, `Night` with `color-scheme: dark`), generous whitespace, centered containers, single-line responsive headers, zero horizontal overflow on `390px` mobile.
- **Accessibility & Controls:** Provide descriptive `aria-label` attributes on icon-only buttons, avoid native `<select>` elements in favor of editorial pill toggles/menus, and keep **all translations and definitions non-italic (`not-italic`)**.
- **Scope Safety:** Never modify personal reading markdown/CSV files in the parent workspace (`/Users/marciohugo/Documents/books`).
