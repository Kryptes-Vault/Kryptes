-- Emergency access: a printed sheet opens the vault after a waiting period its owner can stop.
-- Safe to run more than once. Run it before deploying the matching web app and server.

create table if not exists public.emergency_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- SHA-256 of a value derived from the sheet's key. It finds the row but cannot open anything.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  wrapped_key text not null,
  wrapped_iv text not null,
  scope text not null check (scope in ('family', 'all')),
  wait_days integer not null check (wait_days between 3 and 30),
  created_at timestamptz not null default now(),
  requested_at timestamptz,
  opened_at timestamptz,
  stopped_at timestamptz
);
comment on table public.emergency_access is 'The vault key locked by a key that exists only on a printed sheet. The server hands it out after the waiting period.';
alter table public.emergency_access enable row level security;

-- The server creates rows, after an email has proved that it can warn the owner. The owner can read, stop and cancel
-- straight from the browser, so stopping works even when the server is down.
revoke all on public.emergency_access from anon, authenticated;
grant select, delete on public.emergency_access to authenticated;
grant update (requested_at, opened_at, stopped_at) on public.emergency_access to authenticated;
grant all on public.emergency_access to service_role;

drop policy if exists "emergency_access_select_own" on public.emergency_access;
create policy "emergency_access_select_own" on public.emergency_access for select to authenticated using (user_id = auth.uid());
drop policy if exists "emergency_access_stop_own" on public.emergency_access;
create policy "emergency_access_stop_own" on public.emergency_access for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and requested_at is null and opened_at is null);
drop policy if exists "emergency_access_delete_own" on public.emergency_access;
create policy "emergency_access_delete_own" on public.emergency_access for delete to authenticated using (user_id = auth.uid());
drop policy if exists "require_second_step" on public.emergency_access;
create policy "require_second_step" on public.emergency_access as restrictive for all to authenticated
  using ((select public.second_step_done())) with check ((select public.second_step_done()));
