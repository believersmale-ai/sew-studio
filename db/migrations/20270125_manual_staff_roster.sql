begin;
-- Roster-only staff entries are deliberately NOT studio memberships.
-- They do not create credentials, change the person's primary studio, or
-- enable a secondary login while the cross-studio authorization gate is closed.
create table private.manual_staff_roster (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  email text not null check (length(email) between 3 and 254),
  created_at timestamptz not null default now(),
  unique (shop_id, account_id)
);
revoke all on private.manual_staff_roster from public, anon, authenticated;
commit;
