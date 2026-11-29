-- Mettle Comments: email sign-in, invites and team-only access.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run
-- (confirm "Run this query" if Supabase warns about destructive operations).
-- Requires schema.sql and mentions.sql to have been run first. Safe to run again.

-- 1. Profiles: one per signed-in person. Emails stay in auth.users (private).
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "Team can see names" on public.profiles;
drop policy if exists "People edit their own name" on public.profiles;
create policy "Team can see names" on public.profiles for select to authenticated using (true);
create policy "People edit their own name" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke all on public.profiles from anon, authenticated;
grant select (id, name) on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- Create a profile whenever someone accepts an invite or signs in for the first time.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, name)
  select id, left(split_part(email, '@', 1), 60) from auth.users where email is not null
  on conflict (id) do nothing;

-- 2. Comments and threads record who wrote them from the sign-in, not the browser.
alter table public.threads add column if not exists created_by text default (auth.uid())::text;

create or replace function public.set_comment_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.author_id := auth.uid()::text;
    new.author_name := coalesce((select name from public.profiles where id = auth.uid()), 'Someone');
  end if;
  return new;
end;
$$;
drop trigger if exists comments_set_author on public.comments;
create trigger comments_set_author before insert on public.comments
  for each row execute function public.set_comment_author();

-- 3. Access: only signed-in teammates can read or write. People can delete only
--    their own comments and threads; anyone on the team can resolve.
drop policy if exists "Anyone can read threads" on public.threads;
drop policy if exists "Anyone can create threads" on public.threads;
drop policy if exists "Anyone can resolve threads" on public.threads;
drop policy if exists "Anyone can delete threads" on public.threads;
drop policy if exists "Anyone can read comments" on public.comments;
drop policy if exists "Anyone can add comments" on public.comments;
drop policy if exists "Anyone can delete comments" on public.comments;
drop policy if exists "Team can read threads" on public.threads;
drop policy if exists "Team can create threads" on public.threads;
drop policy if exists "Team can resolve threads" on public.threads;
drop policy if exists "Owners can delete threads" on public.threads;
drop policy if exists "Team can read comments" on public.comments;
drop policy if exists "Team can add comments" on public.comments;
drop policy if exists "Authors can delete comments" on public.comments;

create policy "Team can read threads"     on public.threads for select to authenticated using (true);
create policy "Team can create threads"   on public.threads for insert to authenticated with check (true);
create policy "Team can resolve threads"  on public.threads for update to authenticated using (true) with check (true);
create policy "Owners can delete threads" on public.threads for delete to authenticated using (created_by = (auth.uid())::text);
create policy "Team can read comments"    on public.comments for select to authenticated using (true);
create policy "Team can add comments"     on public.comments for insert to authenticated with check (author_id = (auth.uid())::text);
create policy "Authors can delete comments" on public.comments for delete to authenticated using (author_id = (auth.uid())::text);

revoke all on public.threads, public.comments from anon;
revoke all on public.threads, public.comments from authenticated;
grant select, delete on public.threads, public.comments to authenticated;
grant insert (page, anchor) on public.threads to authenticated;
grant update (resolved, resolved_by) on public.threads to authenticated;
grant insert (thread_id, body, mentions) on public.comments to authenticated;
grant select, insert, update, delete on public.threads, public.comments to service_role;

drop function if exists public.create_thread(text, jsonb, text, text, text);
drop function if exists public.create_thread(text, jsonb, text, text, text, text[]);
create or replace function public.create_thread(p_page text, p_anchor jsonb, p_body text, p_mentions text[])
returns uuid
language plpgsql
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into public.threads (page, anchor) values (p_page, p_anchor) returning id into new_id;
  insert into public.comments (thread_id, body, mentions)
    values (new_id, btrim(p_body), coalesce(p_mentions, '{}'));
  return new_id;
end;
$$;
revoke execute on function public.create_thread(text, jsonb, text, text[]) from public, anon;
grant execute on function public.create_thread(text, jsonb, text, text[]) to authenticated;

-- 4. The open member directory is replaced by profiles.
drop function if exists public.save_member(text, text, text, text);
drop table if exists public.members;

-- 5. Invite log, used to limit how many invites one person can send per day.
create table if not exists public.invites (
  id         bigserial primary key,
  email      text not null,
  invited_by uuid not null,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select, insert on public.invites to service_role;
grant usage on sequence public.invites_id_seq to service_role;
