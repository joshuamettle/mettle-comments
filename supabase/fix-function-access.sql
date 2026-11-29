-- Let Edge Functions (service_role) read and update the comment tables.
-- Newer Supabase projects don't grant this automatically.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.threads, public.comments, public.members to service_role;
