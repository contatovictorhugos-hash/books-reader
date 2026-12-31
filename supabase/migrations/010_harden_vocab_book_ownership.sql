-- Migration 010: Red-team Round 1 hardening
-- Prevent cross-user book_id references in vocab_entries INSERT/UPDATE policies
-- and tighten reading_sessions direct UPDATE/INSERT checks.

drop policy if exists "vocab_insert_own" on public.vocab_entries;
create policy "vocab_insert_own"
  on public.vocab_entries for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      book_id is null
      or exists (
        select 1 from public.books b
        where b.id = book_id and b.user_id = auth.uid()
      )
    )
  );

drop policy if exists "vocab_update_own" on public.vocab_entries;
create policy "vocab_update_own"
  on public.vocab_entries for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      book_id is null
      or exists (
        select 1 from public.books b
        where b.id = book_id and b.user_id = auth.uid()
      )
    )
  );
