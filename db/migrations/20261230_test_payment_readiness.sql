begin;
-- Separate synthetic ledger. Never updates a live order, commerce, entitlement or payment table.
create table if not exists private.payment_sandbox_intents (
 reference text primary key check (reference ~ '^psb-[0-9a-f-]{36}$'),
 request_key uuid not null,
 admin_id uuid not null,
 fixture_tenant uuid not null,
 fixture_item uuid not null,
 provider text not null check(provider in ('paystack','stripe')),
 scenario text not null check(scenario in ('subscription','freelancer')),
 currency text not null check(currency='GHS'),
 channel text not null check(channel in ('card','mobile_money')),
 amount integer not null check(amount between 100 and 10000),
 commission integer not null check(commission between 0 and amount),
 merchant text not null,
 key_fingerprint text not null check(key_fingerprint ~ '^[a-f0-9]{64}$'),
 destination text,
 state text not null default 'pending' check(state in ('pending','checkout_ready','verified_test')),
 provider_session text,
 checkout_url text,
 provider_transaction text,
 fee_minor integer,
 created_at timestamptz not null default now(),
 verified_at timestamptz,
 unique(admin_id,request_key),unique(provider,provider_transaction),unique(provider,provider_session),
 check ((scenario='subscription' and amount=4900 and commission=0 and destination is null) or (scenario='freelancer' and amount=10000 and commission=600 and destination is not null)),
 check (state<>'verified_test' or (verified_at is not null and provider_transaction is not null))
);
revoke all on private.payment_sandbox_intents from public,anon,authenticated;
commit;
