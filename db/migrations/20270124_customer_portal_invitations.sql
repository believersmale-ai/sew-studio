begin;
alter table public.customers add constraint customer_portal_customer_shop_unique unique (id, shop_id);
alter table private.customer_portal_grants add constraint customer_portal_grant_customer_shop_fk foreign key (customer_id, shop_id) references public.customers(id, shop_id) on delete cascade;
create table private.customer_portal_invitations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null,
  shop_id uuid not null,
  invited_email text not null check (invited_email = lower(btrim(invited_email)) and length(invited_email) between 3 and 254),
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  accepted_account_id uuid references private.customer_portal_accounts(id) on delete set null,
  foreign key (customer_id, shop_id) references public.customers(id, shop_id) on delete cascade,
  check (expires_at > created_at)
);
create index customer_portal_invitation_record_idx on private.customer_portal_invitations(shop_id,customer_id);
revoke all on private.customer_portal_invitations from public, authenticated;
commit;
