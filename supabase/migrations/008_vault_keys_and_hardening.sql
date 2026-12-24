-- One vault key per account, one-time links that belong to their maker, and tighter access rules.
-- Safe to run more than once. Run it before deploying the matching web app.

-- ── vault_items: columns the app relied on but no migration ever created ─────────
alter table public.vault_items
  add column if not exists title text,
  add column if not exists metadata jsonb default '{}',
  add column if not exists share_count integer not null default 0;
alter table public.vault_items alter column title drop not null;

comment on column public.vault_items.title is 'Only used by rows from older versions. New rows keep names inside the ciphertext.';
comment on column public.vault_items.website_url is 'Only used by rows from older versions. New rows keep addresses inside the ciphertext.';

-- ── vault_keys: the vault key, wrapped by the master password and by the recovery key ─
create table if not exists public.vault_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  iterations integer not null check (iterations >= 600000),
  salt text not null,
  wrapped_key text not null,
  wrapped_iv text not null,
  recovery_key text not null,
  recovery_iv text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.vault_keys is 'The vault key, encrypted on the device. Neither the server nor the database can open it.';
alter table public.vault_keys enable row level security;

drop policy if exists "vault_keys_select_own" on public.vault_keys;
create policy "vault_keys_select_own" on public.vault_keys for select to authenticated using (user_id = auth.uid());
drop policy if exists "vault_keys_insert_own" on public.vault_keys;
create policy "vault_keys_insert_own" on public.vault_keys for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "vault_keys_update_own" on public.vault_keys;
create policy "vault_keys_update_own" on public.vault_keys for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No delete policy: losing this row would lose the whole vault. The server removes it when the account is emptied.

drop trigger if exists vault_keys_set_updated_at on public.vault_keys;
create trigger vault_keys_set_updated_at before update on public.vault_keys
  for each row execute procedure public.set_vault_items_updated_at();

-- ── shared_secrets: links belong to the person who made them ─────────────────────
alter table public.shared_secrets
  add column if not exists created_by uuid default auth.uid() references auth.users (id) on delete cascade;
create index if not exists shared_secrets_created_by_idx on public.shared_secrets (created_by);

drop policy if exists "shared_secrets_insert_authenticated" on public.shared_secrets;
drop policy if exists "shared_secrets_insert_own" on public.shared_secrets;
create policy "shared_secrets_insert_own" on public.shared_secrets for insert to authenticated
  with check (created_by = auth.uid() and expires_at <= now() + interval '30 days' and length(ciphertext) <= 400000);
drop policy if exists "shared_secrets_deny_select_table" on public.shared_secrets;
drop policy if exists "shared_secrets_select_own" on public.shared_secrets;
create policy "shared_secrets_select_own" on public.shared_secrets for select to authenticated using (created_by = auth.uid());
drop policy if exists "shared_secrets_deny_delete" on public.shared_secrets;
drop policy if exists "shared_secrets_delete_own" on public.shared_secrets;
create policy "shared_secrets_delete_own" on public.shared_secrets for delete to authenticated using (created_by = auth.uid());

-- ── user_otp_secrets: 2FA secrets that older versions stored as plain text ───────
-- The app moves them into the encrypted vault and deletes them the next time their owner unlocks.
create table if not exists public.user_otp_secrets (
  user_id uuid not null references auth.users (id) on delete cascade,
  secret text not null
);
alter table public.user_otp_secrets enable row level security;
drop policy if exists "user_otp_secrets_select_own" on public.user_otp_secrets;
create policy "user_otp_secrets_select_own" on public.user_otp_secrets for select to authenticated using (user_id = auth.uid());
drop policy if exists "user_otp_secrets_delete_own" on public.user_otp_secrets;
create policy "user_otp_secrets_delete_own" on public.user_otp_secrets for delete to authenticated using (user_id = auth.uid());

-- ── two-step sign-in: once an account has it, a session without the second step reads nothing ─
create or replace function public.second_step_done()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.second_step_done() from public;
grant execute on function public.second_step_done() to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['vault_items', 'vault_keys', 'vault_audit_log', 'shared_secrets', 'user_otp_secrets'] loop
    execute format('drop policy if exists "require_second_step" on public.%I', t);
    execute format('create policy "require_second_step" on public.%I as restrictive for all to authenticated using ((select public.second_step_done())) with check ((select public.second_step_done()))', t);
  end loop;
end $$;

-- ── functions that run with raised rights must not trust the caller's search path ─
alter function public.handle_new_user() set search_path = public;

-- ── live updates between a person's devices ──────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vault_items') then
    alter publication supabase_realtime add table public.vault_items;
  end if;
end $$;
