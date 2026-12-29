-- Opt-in only: existing admins remain unchanged. All credentials are private.
begin;
alter table private.sessions add column if not exists admin_mfa_version uuid;
create table if not exists private.admin_mfa (
  admin_id uuid primary key references public.system_admins(id) on delete cascade,
  version uuid not null,
  encrypted_secret text not null,
  enabled_at timestamptz,
  last_counter bigint,
  pending_session_hash text,
  pending_expires_at timestamptz,
  check ((enabled_at is null and pending_session_hash is not null and pending_expires_at is not null)
      or (enabled_at is not null and pending_session_hash is null and pending_expires_at is null))
);
create table if not exists private.admin_mfa_recovery (
  admin_id uuid not null references private.admin_mfa(admin_id) on delete cascade,
  digest text not null,
  used_at timestamptz,
  primary key(admin_id,digest)
);
create table if not exists private.admin_mfa_attempts (
  admin_id uuid not null references public.system_admins(id) on delete cascade,
  purpose text not null check(purpose in ('login','settings')),
  attempts integer not null,
  reset_at timestamptz not null,
  primary key(admin_id,purpose)
);
alter table private.admin_mfa enable row level security;
alter table private.admin_mfa_recovery enable row level security;
alter table private.admin_mfa_attempts enable row level security;
revoke all on private.admin_mfa,private.admin_mfa_recovery,private.admin_mfa_attempts from public,anon,authenticated,service_role;
commit;
