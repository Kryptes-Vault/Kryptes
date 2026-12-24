-- New Supabase projects may not open new tables to the app by default, so say exactly what it may use.
-- Row level security still decides which rows. Safe to run more than once.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on public.vault_items to authenticated;
grant select, insert, update on public.vault_keys to authenticated;
grant select, insert on public.vault_audit_log to authenticated;
grant select, insert, delete on public.shared_secrets to authenticated;
grant select, delete on public.user_otp_secrets to authenticated;

-- The server. It skips row level security, but still needs table rights.
grant select, insert, update, delete on
  public.profiles, public.vault_items, public.vault_keys, public.vault_audit_log, public.shared_secrets,
  public.user_otp_secrets, public.support_grants, public.emergency_access
  to service_role;

-- Only their triggers run these
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.enforce_vault_file_folder_user_match() from public, anon, authenticated;
