begin;
-- Not exposed through the team profile/roster or ordinary authenticated RLS.
create table private.trainee_registration_details (
  trainee_id uuid primary key references public.profiles(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details)='object' and octet_length(details::text)<=16000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on private.trainee_registration_details from public, anon, authenticated;
commit;
