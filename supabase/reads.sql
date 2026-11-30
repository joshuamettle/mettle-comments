-- Mettle Comments: remember when each person last read each thread, so new
-- comments can be marked "New". Run once in the Supabase SQL Editor
-- (paste everything, nothing highlighted, Run). Safe to run again.

create table if not exists public.thread_reads (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  read_at   timestamptz not null default now(),
  primary key (user_id, thread_id)
);
alter table public.thread_reads enable row level security;

-- People only ever see and change their own read markers.
drop policy if exists "People see their own reads" on public.thread_reads;
create policy "People see their own reads" on public.thread_reads
  for select to authenticated using (user_id = auth.uid());

revoke all on public.thread_reads from anon, authenticated;
grant select (thread_id, read_at) on public.thread_reads to authenticated;
grant select, insert, update, delete on public.thread_reads to service_role;

-- Mark a thread as read now (inserts or updates this person's marker).
create or replace function public.mark_thread_read(p_thread uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  stamp timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  insert into public.thread_reads (user_id, thread_id, read_at)
    values (auth.uid(), p_thread, stamp)
    on conflict (user_id, thread_id) do update set read_at = excluded.read_at;
  return stamp;
end;
$$;
revoke execute on function public.mark_thread_read(uuid) from public, anon;
grant execute on function public.mark_thread_read(uuid) to authenticated;
