-- Opt-in studio-user factors, no automatic enrolment and no contact-number backfill.
begin;
alter table private.sessions add column if not exists studio_mfa_version uuid;
alter table private.sessions add column if not exists studio_mfa_pending boolean not null default false;
alter table private.sessions add column if not exists studio_recovery_only boolean not null default false;
alter table private.sessions add constraint studio_session_one_limited_purpose check(not(studio_mfa_pending and studio_recovery_only));
alter table private.native_device_sessions add column if not exists studio_mfa_version uuid;
create table private.studio_mfa (
 user_id uuid primary key references auth.users(id) on delete cascade, version uuid not null,
 encrypted_secret text not null, enabled_at timestamptz,last_counter bigint check(last_counter is null or last_counter>=0),
 pending_session_hash text,pending_expires_at timestamptz,
 check ((enabled_at is null and pending_session_hash is not null and pending_expires_at is not null)
     or (enabled_at is not null and pending_session_hash is null and pending_expires_at is null))
);
create table private.studio_mfa_recovery (
 user_id uuid not null references private.studio_mfa(user_id) on delete cascade,
 digest text not null check(digest ~ '^[a-f0-9]{64}$'),used_at timestamptz,primary key(user_id,digest)
);
create table private.studio_security_attempts (
 user_id uuid not null references auth.users(id) on delete cascade,
 purpose text not null check(purpose in ('login','settings','recovery')),
 attempts integer not null check(attempts>0),reset_at timestamptz not null,primary key(user_id,purpose)
);
create table private.studio_verified_phone (
 user_id uuid primary key references auth.users(id) on delete cascade,
 phone_digest text not null unique check(phone_digest ~ '^[a-f0-9]{64}$'),
 last_four text not null check(last_four ~ '^[0-9]{4}$'),verified_at timestamptz not null
);
-- Only event type/time and actor identity; no factor secret, contact or token.
create table private.studio_security_events (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('mfa-enabled','mfa-disabled','recovery-code-used','mfa-password-recovered')),
 created_at timestamptz not null default now()
);
alter table private.studio_mfa enable row level security;
alter table private.studio_mfa_recovery enable row level security;
alter table private.studio_security_attempts enable row level security;
alter table private.studio_verified_phone enable row level security;
alter table private.studio_security_events enable row level security;
revoke all on private.studio_mfa,private.studio_mfa_recovery,private.studio_security_attempts,private.studio_verified_phone,private.studio_security_events from public,anon,authenticated,service_role;
-- Separate short-lived proof of a verified provider identity; not an auth session.
create table private.studio_google_signup_tickets(
 token_hash text primary key check(token_hash ~ '^[a-f0-9]{64}$'),
 google_sub text not null unique check(length(google_sub) between 1 and 255),
 email text not null check(length(email) between 3 and 254),
 expires_at timestamptz not null
);
-- Expand only the existing intent kind + verifier checks. Keep the proof binding.
alter table private.studio_auth_intents drop constraint studio_auth_intents_kind_check;
alter table private.studio_auth_intents add constraint studio_auth_intents_kind_check check(kind in ('google-login','google-link','google-register','passkey-login','passkey-enroll'));
do $$
declare c record;
begin
 for c in select conname from pg_constraint where conrelid='private.studio_auth_intents'::regclass and contype='c' and pg_get_constraintdef(oid) like '%verifier%' loop
  execute format('alter table private.studio_auth_intents drop constraint %I', c.conname);
 end loop;
end $$;
alter table private.studio_auth_intents add constraint studio_auth_intents_verifier_check check((kind in ('google-login','google-link','google-register'))=(verifier is not null));
alter table private.studio_google_signup_tickets enable row level security;
revoke all on private.studio_google_signup_tickets from public,anon,authenticated,service_role;
commit;
