create table if not exists private.platform_checkout_intents (
 reference text primary key, shop_id text not null, user_id text not null,
 plan text not null check(plan in ('pro','enterprise','academy')),
 cycle text not null check(cycle in ('monthly','annual')),
 amount_minor bigint not null check(amount_minor>0),
 status text not null default 'pending' check(status in ('pending','verified')),
 created_at timestamptz not null default now(), verified_at timestamptz
);
revoke all on private.platform_checkout_intents from public;
