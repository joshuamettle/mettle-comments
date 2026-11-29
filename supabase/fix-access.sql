-- Run this once if schema.sql was run before table access grants were added.
grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.threads to anon, authenticated;
grant select, insert, delete on public.comments to anon, authenticated;
grant update (resolved, resolved_by) on public.threads to anon, authenticated;
grant execute on function public.create_thread(text, jsonb, text, text, text) to anon, authenticated;
