begin;
-- Owner-only supplementary business registration information; ordinary
-- invoice/contact settings and login identity remain in their existing tables.
create table private.studio_registration_details (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object' and octet_length(details::text)<=10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on private.studio_registration_details from public, anon, authenticated;
commit;
