-- Some projects give visitors and members every right on new tables. Row level security still protects the rows,
-- but take away what the app never uses, so one mistake in a rule is not enough. Safe to run more than once.

revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update, delete on public.vault_items to authenticated;
grant select, insert, update on public.vault_keys to authenticated;
grant select, insert on public.vault_audit_log to authenticated;
grant select, insert, delete on public.shared_secrets to authenticated;
grant select, delete on public.user_otp_secrets to authenticated;
grant select, delete on public.emergency_access to authenticated;
grant update (requested_at, opened_at, stopped_at) on public.emergency_access to authenticated;

alter function public.set_vault_items_updated_at() set search_path = '';
alter function public.set_vault_folders_updated_at() set search_path = '';
alter function public.set_vault_files_updated_at() set search_path = '';
