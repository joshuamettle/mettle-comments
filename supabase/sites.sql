-- Mettle Comments: keep each site's comments separate, and remember where
-- each thread was left so email links open the right site.
-- Run once in the Supabase SQL Editor (paste everything, nothing highlighted, Run).
-- Requires auth.sql to have been run first. Safe to run again.

-- project: groups comments (by default the site's host, e.g. my-prototype.vercel.app)
-- origin:  the address the thread was left on, used for links in emails
alter table public.threads add column if not exists project text;
alter table public.threads add column if not exists origin text;

-- Existing comments belong to the Mettle Comments demo site.
update public.threads set project = 'mettle-comments' where project is null;
update public.threads set origin = 'https://mettle-comments.vercel.app' where origin is null;

alter table public.threads alter column project set not null;
alter table public.threads drop constraint if exists threads_project_check;
alter table public.threads add constraint threads_project_check check (char_length(project) between 1 and 200);
alter table public.threads drop constraint if exists threads_origin_check;
alter table public.threads add constraint threads_origin_check
  check (origin is null or (origin ~ '^https?://[^/\s]+$' and char_length(origin) <= 300));

create index if not exists threads_project_page_idx on public.threads (project, page);

grant insert (page, anchor, project, origin) on public.threads to authenticated;

drop function if exists public.create_thread(text, jsonb, text, text[]);
create or replace function public.create_thread(
  p_project text, p_origin text, p_page text, p_anchor jsonb, p_body text, p_mentions text[]
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  new_id uuid;
begin
  insert into public.threads (project, origin, page, anchor)
    values (p_project, p_origin, p_page, p_anchor)
    returning id into new_id;
  insert into public.comments (thread_id, body, mentions)
    values (new_id, btrim(p_body), coalesce(p_mentions, '{}'));
  return new_id;
end;
$$;
revoke execute on function public.create_thread(text, text, text, jsonb, text, text[]) from public, anon;
grant execute on function public.create_thread(text, text, text, jsonb, text, text[]) to authenticated;
