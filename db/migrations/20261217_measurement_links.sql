begin;
create table private.remote_measurement_links (
 token_hash text primary key,
 customer_id uuid not null references public.customers(id) on delete cascade,
 issued_by uuid not null,
 expires_at timestamptz not null default now()+interval '48 hours',
 used_at timestamptz,
 revoked_at timestamptz
);
create index on private.remote_measurement_links(customer_id);
revoke all on private.remote_measurement_links from public;
commit;
