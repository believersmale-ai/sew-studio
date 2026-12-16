begin;
-- Record who reset an account, without recording a password, hash or token.
create table if not exists private.studio_member_password_resets (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  member_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists studio_member_password_resets_shop_idx
  on private.studio_member_password_resets(shop_id,created_at desc);
revoke all on private.studio_member_password_resets from public,anon,authenticated;
commit;
