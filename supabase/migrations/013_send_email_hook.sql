-- Lets Supabase hand its emails (codes, resets, security notices) to the mailer from inside the database.
-- Turn it on under Authentication, Hooks, Send Email, Postgres, public.send_email_hook. Safe to run more than once.
-- The sending Gmail address is kept in the Vault: select vault.create_secret('you@gmail.com', 'sender_email');

alter table public.mail_jobs drop constraint if exists mail_jobs_kind_check;
alter table public.mail_jobs add constraint mail_jobs_kind_check check (kind in ('new_account', 'check', 'message', 'alert', 'auth'));

create or replace function public.mail_sender() returns text
language sql stable security definer set search_path = ''
as $$ select decrypted_secret from vault.decrypted_secrets where name = 'sender_email' $$;

create or replace function public.send_email_hook(event jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare job uuid;
begin
  insert into public.mail_jobs (kind, message) values ('auth', event) returning id into job;
  perform public.call_mailer(job);
  return '{}'::jsonb;
end $$;

revoke execute on function public.mail_sender(), public.send_email_hook(jsonb) from public, anon, authenticated;
grant execute on function public.mail_sender() to service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema public to supabase_auth_admin;
    grant execute on function public.send_email_hook(jsonb) to supabase_auth_admin;
  end if;
end $$;
