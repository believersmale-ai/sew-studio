begin;
-- Server-only credentials. Existing password/session rows and RLS policies are unchanged.
create table private.studio_google_links (
 user_id uuid primary key references auth.users(id) on delete cascade,
 google_sub text not null unique check (length(google_sub) between 1 and 255),
 credential_version text not null check (length(credential_version)=64),
 linked_at timestamptz not null default now()
);
create table private.studio_passkeys (
 credential_id text primary key check (length(credential_id) between 1 and 1024),
 user_id uuid not null references auth.users(id) on delete cascade,
 public_key bytea not null,
 counter bigint not null check (counter between 0 and 4294967295),
 credential_version text not null check (length(credential_version)=64),
 device_type text not null check (device_type in ('singleDevice','multiDevice')),
 backed_up boolean not null,
 created_at timestamptz not null default now(),
 last_used_at timestamptz
);
create index studio_passkeys_user_idx on private.studio_passkeys(user_id);
create table private.studio_auth_intents (
 state_hash text primary key,
 binder_hash text not null,
 kind text not null check (kind in ('google-login','google-link','passkey-login','passkey-enroll')),
 challenge text not null,
 verifier text,
 user_id uuid references auth.users(id) on delete cascade,
 credential_version text,
 session_hash text,
 expires_at timestamptz not null,
 check ((kind in ('google-link','passkey-enroll')) = (user_id is not null and credential_version is not null and session_hash is not null)),
 check ((kind in ('google-login','google-link')) = (verifier is not null))
);
create index studio_auth_intents_expiry_idx on private.studio_auth_intents(expires_at);
revoke all on private.studio_google_links, private.studio_passkeys, private.studio_auth_intents from public, anon, authenticated, service_role;
commit;
