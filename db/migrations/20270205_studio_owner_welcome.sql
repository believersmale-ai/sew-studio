-- Created only as part of successful self-service studio registration. No backfill.
create table private.studio_owner_welcomes (
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  email_state text not null default 'pending'
    check (email_state in ('pending', 'attempting', 'accepted', 'unconfirmed')),
  primary key (shop_id, owner_id)
);
revoke all on private.studio_owner_welcomes from public;
