alter table public.shops add column if not exists academy_paid_until timestamptz;
create table if not exists private.academy_addon_prices (
 cycle text primary key check(cycle in ('monthly','annual')),
 amount_minor bigint not null check(amount_minor between 1 and 100000000000),
 enabled boolean not null default false,
 updated_by text not null,
 updated_at timestamptz not null default now()
);
revoke all on private.academy_addon_prices from public;
