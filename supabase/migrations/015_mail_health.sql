-- Remembers whether Kryptes can send email, so the person who runs it can see it in the app, is warned again if a warning
-- did not get out, and hears when it works again. Safe to run more than once.
-- Say who runs Kryptes:
--   insert into public.site_owners select id from auth.users where email = 'you@example.com' on conflict do nothing;

create table if not exists public.site_owners (user_id uuid primary key references auth.users (id) on delete cascade);
comment on table public.site_owners is 'Accounts that see the state of Kryptes emails. It opens nothing else.';

create table if not exists public.mail_health (
  one boolean primary key default true check (one),
  checked_at timestamptz,
  broken_since timestamptz,
  fixed_at timestamptz,
  reason text,
  refused boolean not null default false,
  backup boolean not null default false,
  backup_at timestamptz,
  backup_error text
);
comment on table public.mail_health is 'One row: whether Gmail takes our emails, and whether the backup sender works.';
insert into public.mail_health default values on conflict do nothing;

alter table public.site_owners enable row level security;
alter table public.mail_health enable row level security;
revoke all on public.site_owners, public.mail_health from anon, authenticated;
grant select, update on public.mail_health to service_role;
grant select on public.site_owners to service_role;

alter table public.mail_jobs drop constraint if exists mail_jobs_kind_check;
alter table public.mail_jobs add constraint mail_jobs_kind_check check (kind in ('new_account', 'check', 'message', 'alert', 'auth', 'test'));

-- Saves what the mailer just saw. When Gmail works again it returns since when it was broken, to one caller only.
create or replace function public.mail_result(works boolean, why text, no_password boolean, has_backup boolean) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare since timestamptz;
begin
  select broken_since into since from public.mail_health where one for update;
  if works then
    update public.mail_health set checked_at = now(), broken_since = null, reason = null, refused = false, backup = has_backup,
      fixed_at = case when since is null then fixed_at else now() end where one;
    return since;
  end if;
  update public.mail_health set checked_at = now(), broken_since = coalesce(since, now()), reason = left(why, 300), refused = no_password, backup = has_backup where one;
  return null;
end $$;

-- The owner's address if a warning may go out now, otherwise nothing. Once a day, or again after three hours if it was fixed in between.
create or replace function public.claim_mail_alert() returns text
language plpgsql security definer set search_path = ''
as $$
declare fixed timestamptz := (select fixed_at from public.mail_health where one);
begin
  perform pg_advisory_xact_lock(740012);
  if exists (
    select 1 from public.mail_jobs where kind = 'alert' and created_at > now() - interval '23 hours'
      and not (fixed is not null and fixed > created_at and created_at < now() - interval '3 hours')
  ) then return null; end if;
  insert into public.mail_jobs (kind, sent_at) values ('alert', now());
  return public.mail_owner();
end $$;

-- For the app. Anyone else gets nothing.
create or replace function public.owner_mail() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('checked', h.checked_at, 'since', h.broken_since, 'reason', h.reason, 'refused', h.refused,
    'backup', h.backup, 'backupAt', h.backup_at, 'backupError', h.backup_error)
  from public.mail_health h where exists (select 1 from public.site_owners o where o.user_id = (select auth.uid()));
$$;

-- Asks the mailer to check Gmail now ('check') or to send a sample warning through the backup ('test'). At most one of each in 20 seconds.
create or replace function public.owner_mail_try(what text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare j uuid;
begin
  if what not in ('check', 'test') or not exists (select 1 from public.site_owners where user_id = (select auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(740013);
  if exists (select 1 from public.mail_jobs where kind = what and created_at > now() - interval '20 seconds') then return false; end if;
  insert into public.mail_jobs (kind) values (what) returning id into j;
  perform public.call_mailer(j);
  return true;
end $$;

revoke execute on function public.mail_result(boolean, text, boolean, boolean), public.claim_mail_alert(), public.owner_mail(), public.owner_mail_try(text) from public, anon, authenticated;
grant execute on function public.mail_result(boolean, text, boolean, boolean), public.claim_mail_alert() to service_role;
grant execute on function public.owner_mail(), public.owner_mail_try(text) to authenticated;
