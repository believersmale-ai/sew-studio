begin;
create table if not exists private.trial_extension_history (
  id bigint generated always as identity primary key,
  shop_id text not null,
  admin_id text not null,
  admin_email text not null,
  previous_expiry timestamptz,
  new_expiry timestamptz not null,
  days integer not null check (days between 1 and 365),
  reason text not null check (length(trim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists trial_extension_history_shop_idx on private.trial_extension_history (shop_id, created_at desc, id desc);
revoke all on private.trial_extension_history from public;
commit;
