begin;
create table if not exists private.subscription_prices (
 plan text not null check(plan in ('pro','enterprise')),
 cycle text not null check(cycle in ('monthly','annual')),
 amount_minor bigint not null check(amount_minor between 1 and 100000000000),
 enabled boolean not null default false,
 updated_by text not null,
 updated_at timestamptz not null default now(),
 primary key(plan,cycle)
);
revoke all on private.subscription_prices from public;
commit;
