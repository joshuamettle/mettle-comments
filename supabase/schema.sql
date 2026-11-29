-- Mettle Comments database setup.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run again; it only creates what is missing.

create table if not exists public.threads (
  id          uuid primary key default gen_random_uuid(),
  page        text not null check (char_length(page) between 1 and 500),
  anchor      jsonb not null check (pg_column_size(anchor) < 8000),
  resolved    boolean not null default false,
  resolved_by jsonb check (resolved_by is null or pg_column_size(resolved_by) < 500),
  created_at  timestamptz not null default now()
);

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.threads(id) on delete cascade,
  author_id   text not null check (char_length(author_id) between 1 and 100),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 60),
  body        text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at  timestamptz not null default now()
);

create index if not exists threads_page_idx on public.threads (page);
create index if not exists comments_thread_idx on public.comments (thread_id, created_at);

-- Access: there is no sign-in, so anyone who has the site can read and write.
alter table public.threads enable row level security;
alter table public.comments enable row level security;

drop policy if exists "Anyone can read threads" on public.threads;
drop policy if exists "Anyone can create threads" on public.threads;
drop policy if exists "Anyone can resolve threads" on public.threads;
drop policy if exists "Anyone can delete threads" on public.threads;
create policy "Anyone can read threads"    on public.threads for select to anon, authenticated using (true);
create policy "Anyone can create threads"  on public.threads for insert to anon, authenticated with check (true);
create policy "Anyone can resolve threads" on public.threads for update to anon, authenticated using (true) with check (true);
create policy "Anyone can delete threads"  on public.threads for delete to anon, authenticated using (true);

drop policy if exists "Anyone can read comments" on public.comments;
drop policy if exists "Anyone can add comments" on public.comments;
drop policy if exists "Anyone can delete comments" on public.comments;
create policy "Anyone can read comments"   on public.comments for select to anon, authenticated using (true);
create policy "Anyone can add comments"    on public.comments for insert to anon, authenticated with check (true);
create policy "Anyone can delete comments" on public.comments for delete to anon, authenticated using (true);

-- Table access for the public (publishable key) role. Newer Supabase projects
-- don't grant this automatically. Threads may only have their resolved state
-- changed; comments can't be edited.
grant usage on schema public to anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.threads, public.comments to service_role;
grant select, insert, delete on public.threads to anon, authenticated;
grant select, insert, delete on public.comments to anon, authenticated;
revoke update on public.threads from anon, authenticated;
grant update (resolved, resolved_by) on public.threads to anon, authenticated;
revoke update on public.comments from anon, authenticated;

-- Create a thread and its first comment in one step, so nobody ever sees an empty thread.
create or replace function public.create_thread(
  p_page text, p_anchor jsonb, p_author_id text, p_author_name text, p_body text
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into public.threads (page, anchor) values (p_page, p_anchor) returning id into new_id;
  insert into public.comments (thread_id, author_id, author_name, body)
    values (new_id, p_author_id, btrim(p_author_name), btrim(p_body));
  return new_id;
end;
$$;
grant execute on function public.create_thread(text, jsonb, text, text, text) to anon, authenticated;

-- Live updates: broadcast changes to everyone viewing the page.
alter table public.comments replica identity full; -- deletes include thread_id
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'threads') then
    alter publication supabase_realtime add table public.threads;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'comments') then
    alter publication supabase_realtime add table public.comments;
  end if;
end $$;
