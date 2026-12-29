begin;
create table private.studio_resource_register (
 id uuid primary key, shop_id uuid not null references public.shops(id) on delete cascade,
 kind text not null check(kind in ('remnant','supplier','wage')),
 description text not null check(length(description) between 1 and 500),
 quantity numeric(14,3) not null check(quantity>0),
 unit text not null, recorded_on date not null,
 state text not null default 'open' check(state in ('open','closed')),
 created_at timestamptz not null default now(),
 closed_at timestamptz
);
revoke all on private.studio_resource_register from public;
create index on private.studio_resource_register(shop_id,kind,recorded_on);
commit;
