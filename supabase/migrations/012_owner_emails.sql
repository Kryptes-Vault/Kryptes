-- Emails that are not part of signing in: "new account" for the owner, a check that Gmail still works, and the server's
-- emergency emails. The function in supabase/functions/mailer sends them. Safe to run more than once.
-- It stays quiet until two values are in the Vault:
--   select vault.create_secret('https://YOUR_PROJECT.supabase.co', 'project_url');
--   select vault.create_secret('you@example.com', 'owner_email');

create table if not exists public.mail_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new_account', 'check', 'message', 'alert')),
  user_id uuid references auth.users (id) on delete cascade,
  message jsonb,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  tries integer not null default 0,
  sent_at timestamptz
);
comment on table public.mail_jobs is 'Emails waiting to go out. The text is removed once sent.';
create unique index if not exists mail_jobs_one_per_account on public.mail_jobs (user_id) where kind = 'new_account';
create index if not exists mail_jobs_created_idx on public.mail_jobs (created_at);
alter table public.mail_jobs enable row level security;
revoke all on public.mail_jobs from anon, authenticated;
grant select, insert, update, delete on public.mail_jobs to service_role;

create or replace function public.mail_owner() returns text
language sql stable security definer set search_path = ''
as $$ select decrypted_secret from vault.decrypted_secrets where name = 'owner_email' $$;

-- Hands a job to one caller only
create or replace function public.claim_mail_job(job uuid) returns setof public.mail_jobs
language sql security definer set search_path = ''
as $$
  update public.mail_jobs set claimed_at = now(), tries = tries + 1
  where id = job and kind <> 'alert' and sent_at is null and tries < 5 and (claimed_at is null or claimed_at < now() - interval '2 minutes')
  returning *;
$$;

-- The owner's address if no "Gmail is broken" email went out in the last day, otherwise nothing
create or replace function public.claim_mail_alert() returns text
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(740012);
  if exists (select 1 from public.mail_jobs where kind = 'alert' and created_at > now() - interval '23 hours') then return null; end if;
  insert into public.mail_jobs (kind, sent_at) values ('alert', now());
  return public.mail_owner();
end $$;

create or replace function public.call_mailer(job uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
begin
  if base is not null then
    perform net.http_post(url := base || '/functions/v1/mailer', body := jsonb_build_object('job', job), timeout_milliseconds := 20000);
  end if;
end $$;

-- An account counts once its email is confirmed, or at once when it came from Google, Microsoft, X or LinkedIn
create or replace function public.tell_owner_about_account() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare job uuid;
begin
  if new.email_confirmed_at is not null or coalesce(new.raw_app_meta_data ->> 'provider', 'email') <> 'email' then
    insert into public.mail_jobs (kind, user_id) values ('new_account', new.id) on conflict do nothing returning id into job;
    if job is not null then perform public.call_mailer(job); end if;
  end if;
  return new;
exception when others then
  raise warning 'owner email: %', sqlerrm; -- never stand between a person and their account
  return new;
end $$;
drop trigger if exists on_auth_user_ready on auth.users;
create trigger on_auth_user_ready after insert or update of email_confirmed_at, raw_app_meta_data on auth.users
  for each row execute procedure public.tell_owner_about_account();

-- Every six hours: does Gmail still let us in? Also tries unsent owner emails again and clears old rows.
create or replace function public.mail_check() returns void
language plpgsql security definer set search_path = ''
as $$
declare j uuid;
begin
  delete from public.mail_jobs where kind <> 'new_account' and created_at < now() - interval '14 days';
  for j in select id from public.mail_jobs where kind = 'new_account' and sent_at is null and tries < 5 and created_at > now() - interval '3 days' limit 20 loop
    perform public.call_mailer(j);
  end loop;
  insert into public.mail_jobs (kind) values ('check') returning id into j;
  perform public.call_mailer(j);
end $$;

revoke execute on function public.mail_owner(), public.claim_mail_job(uuid), public.claim_mail_alert(), public.call_mailer(uuid),
  public.tell_owner_about_account(), public.mail_check() from public, anon, authenticated;
grant execute on function public.mail_owner(), public.claim_mail_job(uuid), public.claim_mail_alert() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net with schema extensions; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('kryptes-mail-check', '17 */6 * * *', 'select public.mail_check()');
  end if;
end $$;
