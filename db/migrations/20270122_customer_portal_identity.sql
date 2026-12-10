begin;
-- Customer identities are independent of staff credentials and memberships.
create table private.customer_portal_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
  password_hash text not null,
  email_verified_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now()
);
-- A verified email alone must never automatically grant access to a customer record.
create table private.customer_portal_grants (
  account_id uuid not null references private.customer_portal_accounts(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key(account_id, customer_id, shop_id)
);
create index customer_portal_grants_customer_idx on private.customer_portal_grants(customer_id, shop_id);
create table private.customer_portal_sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references private.customer_portal_accounts(id) on delete cascade,
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);
create index customer_portal_sessions_account_idx on private.customer_portal_sessions(account_id);
revoke all on private.customer_portal_accounts, private.customer_portal_grants, private.customer_portal_sessions from public, authenticated;
commit;
