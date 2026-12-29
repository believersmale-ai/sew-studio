begin;
create table private.international_cost_records (
 id uuid primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 category text not null check(category in ('shipping','customs','payment_fee','other')),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 amount numeric(14,2) not null check(amount>0),
 ghs_per_unit numeric(16,8) not null check(ghs_per_unit>0),
 reference text not null check(length(reference) between 1 and 500),
 recorded_by uuid not null,
 created_at timestamptz not null default now()
);
create index on private.international_cost_records(order_id,created_at desc);
revoke all on private.international_cost_records from public;
commit;
