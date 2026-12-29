create table if not exists private.trial_alignment_history (
  id bigint generated always as identity primary key,
  shop_id uuid not null,
  admin_id text not null,
  registration_at timestamptz not null,
  previous_expiry timestamptz not null,
  new_expiry timestamptz not null,
  changed_at timestamptz not null default now()
);
revoke all on private.trial_alignment_history from public;
