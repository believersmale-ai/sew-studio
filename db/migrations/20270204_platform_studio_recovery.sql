begin;

create table if not exists private.platform_studio_recoveries (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  actor_id uuid not null references public.system_admins(id) on delete cascade,
  email_at_issue text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check (expires_at > created_at)
);
create index if not exists platform_recovery_user_created on private.platform_studio_recoveries(user_id,created_at desc);
create index if not exists platform_recovery_actor_created on private.platform_studio_recoveries(actor_id,created_at desc);
revoke all on private.platform_studio_recoveries from public, anon, authenticated, service_role;

commit;
