-- No accounts/grants created. Isolated business principal/audience, optional explicit linked identity.
begin;
create table private.business_accounts(
 user_id uuid primary key default gen_random_uuid(),
 linked_user_id uuid unique references auth.users(id) on delete restrict,
 independent_password_hash text, independent_factor_version uuid, independent_factor_secret text, independent_last_counter bigint,
 email text not null unique check(email=lower(trim(email)) and length(email) between 3 and 254),
 display_name text not null check(length(display_name) between 1 and 100),
 membership_version uuid not null default gen_random_uuid(),
 status text not null default 'pending' check(status in ('pending','active','revoked')),
 activated_at timestamptz,
 check(status<>'active' or activated_at is not null),
 check(linked_user_id is null or (independent_password_hash is null and independent_factor_version is null and independent_factor_secret is null and independent_last_counter is null)),
 check((independent_factor_version is null)=(independent_factor_secret is null)),
 check(status<>'active' or linked_user_id is not null or (independent_password_hash is not null and independent_factor_version is not null))
);
create table private.business_invites(
 account_id uuid primary key references private.business_accounts(user_id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null, consumed_at timestamptz, revoked_at timestamptz,
 verified_recipient text, recipient_verified_at timestamptz,
 pending_hash text unique check(pending_hash ~ '^[0-9a-f]{64}$'), pending_expires_at timestamptz, pending_password_hash text, pending_factor_version uuid, pending_factor_secret text
);
create table private.business_sessions(
 token_hash text primary key check(token_hash ~ '^[0-9a-f]{64}$'),
 account_id uuid not null references private.business_accounts(user_id) on delete cascade,
 membership_version uuid not null, credential_sha text not null check(credential_sha ~ '^[0-9a-f]{64}$'),
 studio_mfa_version uuid not null, factor_kind text not null default 'linked' check(factor_kind in ('linked','independent')), created_at timestamptz not null default now(),
 last_activity_at timestamptz not null default now(),expires_at timestamptz not null,revoked_at timestamptz,
 check(expires_at>created_at)
);
create index business_sessions_account_idx on private.business_sessions(account_id);
create table private.business_recovery_codes(account_id uuid not null references private.business_accounts(user_id) on delete cascade,digest text not null check(digest ~ '^[a-f0-9]{64}$'),used_at timestamptz,primary key(account_id,digest));
create table private.business_attempts(key text primary key,attempts integer not null check(attempts>0),reset_at timestamptz not null);
create table private.business_proposals(
 id uuid primary key default gen_random_uuid(),category text not null check(category in ('subscription','training','operations')),
 title text not null check(length(title) between 1 and 140),summary text not null check(length(summary) between 1 and 600),
 status text not null default 'pending' check(status in ('pending','supported','revision_requested')),
 version int not null default 1 check(version>=1), created_at timestamptz not null default now(),
 decided_at timestamptz,decided_by uuid references private.business_accounts(user_id) on delete restrict,
 decision_reason text check(length(decision_reason)<=500)
);
create table private.business_audit(id uuid primary key default gen_random_uuid(),account_id uuid not null references private.business_accounts(user_id) on delete restrict,
 action text not null check(action in ('activated','signed-in','signed-out','proposal-decision','independent-recovery-code-used')),proposal_id uuid references private.business_proposals(id) on delete restrict,proposal_version int,created_at timestamptz not null default now());
alter table private.business_accounts enable row level security;
alter table private.business_recovery_codes enable row level security;
alter table private.business_invites enable row level security;
alter table private.business_sessions enable row level security;
alter table private.business_attempts enable row level security;
alter table private.business_proposals enable row level security;
alter table private.business_audit enable row level security;
revoke all on private.business_accounts,private.business_invites,private.business_sessions,private.business_attempts,private.business_recovery_codes,private.business_proposals,private.business_audit from public,anon,authenticated,service_role;
commit;
