-- Mettle Comments: email thread participants on replies, not only @mentions.
-- Run once in the Supabase SQL Editor (paste everything, nothing highlighted, Run).
-- The notify-mentions function decides who to email; this just calls it for every new comment.
create or replace function public.notify_mentions()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url := 'https://jbwonjltoihajafeezyd.supabase.co/functions/v1/notify-mentions',
    body := jsonb_build_object('comment_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
end;
$$;
