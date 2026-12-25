-- When the family last practised with the emergency sheet. Only the server writes it, after emailing the owner.
-- A time before created_at belongs to an older sheet. Safe to run more than once.

alter table public.emergency_access add column if not exists practised_at timestamptz;
