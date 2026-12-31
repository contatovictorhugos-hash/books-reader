-- Migration 009: Book ratings/status/review, reading_sessions metrics, and vocab entry_kind

-- 1. Books: reading_status, rating, review, finished_at
alter table public.books
  add column if not exists reading_status text not null default 'want_to_read'
    check (reading_status in ('want_to_read', 'reading', 'finished')),
  add column if not exists rating smallint
    check (rating is null or (rating >= 1 and rating <= 5)),
  add column if not exists review text not null default ''
    check (char_length(review) <= 2000),
  add column if not exists finished_at timestamptz;

update public.books
set
  reading_status = case
    when overall_progress >= 0.98 then 'finished'
    when overall_progress > 0 then 'reading'
    else 'want_to_read'
  end,
  finished_at = case
    when overall_progress >= 0.98 then coalesce(finished_at, last_read_at, updated_at)
    else finished_at
  end
where reading_status = 'want_to_read'
  and overall_progress > 0;

-- 2. Vocab entries: entry_kind ('word' | 'phrase')
alter table public.vocab_entries
  add column if not exists entry_kind text not null default 'word'
    check (entry_kind in ('word', 'phrase'));

update public.vocab_entries
set entry_kind = 'phrase'
where is_phrase = true and entry_kind = 'word';

-- 3. Reading sessions: daily per-user per-book metrics
create table if not exists public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  activity_date date not null default current_date,
  pages_read integer not null default 0 check (pages_read >= 0 and pages_read <= 10000),
  chapters_read integer not null default 0 check (chapters_read >= 0 and chapters_read <= 500),
  minutes_spent double precision not null default 0 check (minutes_spent >= 0 and minutes_spent <= 1440),
  updated_at timestamptz not null default now(),
  unique (user_id, book_id, activity_date)
);

create index if not exists idx_reading_sessions_user_date
  on public.reading_sessions (user_id, activity_date desc);

alter table public.reading_sessions enable row level security;

drop policy if exists "Users can view own reading sessions" on public.reading_sessions;
create policy "Users can view own reading sessions"
  on public.reading_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own reading sessions" on public.reading_sessions;
create policy "Users can insert own reading sessions"
  on public.reading_sessions for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update own reading sessions" on public.reading_sessions;
create policy "Users can update own reading sessions"
  on public.reading_sessions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own reading sessions" on public.reading_sessions;
create policy "Users can delete own reading sessions"
  on public.reading_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Atomic RPC to log reading activity (clamped & strictly scoped to auth.uid())
create or replace function public.log_reading_activity(
  p_book_id uuid,
  p_pages integer default 0,
  p_chapters integer default 0,
  p_minutes double precision default 0
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pages integer := greatest(0, least(50, coalesce(p_pages, 0)));
  v_chapters integer := greatest(0, least(10, coalesce(p_chapters, 0)));
  v_minutes double precision := greatest(0, least(60, coalesce(p_minutes, 0)));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.books b
    where b.id = p_book_id and b.user_id = v_uid
  ) then
    raise exception 'Book not found';
  end if;

  if v_pages = 0 and v_chapters = 0 and v_minutes = 0 then
    return;
  end if;

  insert into public.reading_sessions (
    user_id,
    book_id,
    activity_date,
    pages_read,
    chapters_read,
    minutes_spent,
    updated_at
  )
  values (
    v_uid,
    p_book_id,
    current_date,
    v_pages,
    v_chapters,
    v_minutes,
    now()
  )
  on conflict (user_id, book_id, activity_date)
  do update set
    pages_read = least(10000, reading_sessions.pages_read + excluded.pages_read),
    chapters_read = least(500, reading_sessions.chapters_read + excluded.chapters_read),
    minutes_spent = least(1440, reading_sessions.minutes_spent + excluded.minutes_spent),
    updated_at = now();
end;
$$;

revoke all on function public.log_reading_activity(uuid, integer, integer, double precision) from public, anon;
grant execute on function public.log_reading_activity(uuid, integer, integer, double precision) to authenticated;
