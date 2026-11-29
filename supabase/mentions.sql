-- Mettle Comments: @mentions with email notifications.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Requires schema.sql to have been run first. Safe to run again.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;

-- People who can be @mentioned. Emails are private: the public key can read
-- only id and name, and can change a profile only with that browser's secret.
create table if not exists public.members (
  id          text primary key check (char_length(id) between 1 and 100),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  email       text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  secret_hash text not null,
  updated_at  timestamptz not null default now()
);
alter table public.members enable row level security;I 
drop policy if exists "Anyone can see member names" on public.members;
create policy "Anyone can see member names" on public.members for select to anon, authenticated using (true);
revoke all on public.members from anon, authenticated;
grant select (id, name) on public.members to anon, authenticated;
-- Edge Functions read emails and mark comments as notified.
grant select, insert, update, delete on public.threads, public.comments, public.members to service_role;

create or replace function public.save_member(p_id text, p_name text, p_email text, p_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  hash text := encode(digest(p_secret, 'sha256'), 'hex');
  existing text;
begin
  if p_secret is null or char_length(p_secret) < 20 then
    raise exception 'Invalid member secret';
  end if;
  select secret_hash into existing from public.members where id = p_id;
  if existing is not null and existing <> hash then
    raise exception 'This profile belongs to another browser';
  end if;
  insert into public.members (id, name, email, secret_hash, updated_at)
  values (p_id, btrim(p_name), nullif(lower(btrim(p_email)), ''), hash, now())
  on conflict (id) do update
    set name = excluded.name, email = excluded.email, updated_at = now();
end;
$$;
revoke execute on function public.save_member(text, text, text, text) from public;
grant execute on function public.save_member(text, text, text, text) to anon, authenticated;

-- Who each comment mentions, and whether their emails have gone out.
alter table public.comments add column if not exists mentions text[] not null default '{}';
alter table public.comments add column if not exists notified_at timestamptz;
alter table public.comments drop constraint if exists comments_mentions_limit;
alter table public.comments add constraint comments_mentions_limit check (cardinality(mentions) <= 20);

-- The public key may set only these columns when adding a comment.
revoke insert on public.comments from anon, authenticated;
grant insert (thread_id, author_id, author_name, body, mentions) on public.comments to anon, authenticated;

-- create_thread now also takes the mentions of the first comment.
drop function if exists public.create_thread(text, jsonb, text, text, text);
create or replace function public.create_thread(
  p_page text, p_anchor jsonb, p_author_id text, p_author_name text, p_body text, p_mentions text[]
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into public.threads (page, anchor) values (p_page, p_anchor) returning id into new_id;
  insert into public.comments (thread_id, author_id, author_name, body, mentions)
    values (new_id, p_author_id, btrim(p_author_name), btrim(p_body), coalesce(p_mentions, '{}'));
  return new_id;
end;
$$;
grant execute on function public.create_thread(text, jsonb, text, text, text, text[]) to anon, authenticated;

-- When a comment mentions someone, ask the notify-mentions Edge Function to
-- email them. The function looks everything up itself and sends each
-- comment's emails at most once, so the call carries only the comment id.
create or replace function public.notify_mentions()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  -- Called for every new comment; the function emails @mentioned people and,
  -- on replies, everyone already in the thread.
  perform net.http_post(
    url := 'https://jbwonjltoihajafeezyd.supabase.co/functions/v1/notify-mentions',
    body := jsonb_build_object('comment_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
end;
$$;
revoke execute on function public.notify_mentions() from public, anon, authenticated;

drop trigger if exists comments_notify_mentions on public.comments;
create trigger comments_notify_mentions
  after insert on public.comments
  for each row execute function public.notify_mentions();
