begin;
create table if not exists private.subscription_payments (
 id bigint generated always as identity primary key,
 shop_id text not null,
 plan text not null check (plan in ('pro','enterprise')),
 amount_minor bigint not null check (amount_minor > 0),
 currency text not null check (currency ~ '^[A-Z]{3}$'),
 reference text not null unique check (length(trim(reference)) between 1 and 150),
 paid_at timestamptz not null,
 period_start date not null,
 period_end date not null check (period_end > period_start),
 recorded_by text not null,
 created_at timestamptz not null default now()
);
create index if not exists subscription_payments_shop_idx on private.subscription_payments(shop_id, period_end desc);
revoke all on private.subscription_payments from public;
commit;
