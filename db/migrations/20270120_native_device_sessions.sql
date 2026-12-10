begin;
create table if not exists private.native_device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  shop_id uuid not null,
  access_digest text not null unique check (access_digest ~ '^[a-f0-9]{64}$'),
  refresh_digest text not null unique check (refresh_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  check (access_expires_at <= refresh_expires_at)
);
create index if not exists native_device_sessions_user_shop_idx on private.native_device_sessions(user_id, shop_id);
create table if not exists private.native_consumed_refresh_tokens (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  session_id uuid not null references private.native_device_sessions(id) on delete cascade,
  consumed_at timestamptz not null default now()
);
revoke all on private.native_device_sessions, private.native_consumed_refresh_tokens from public;
commit;
