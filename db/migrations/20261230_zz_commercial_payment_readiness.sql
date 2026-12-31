begin;
-- Additive, default empty. No data migration, plan changes, or release activation.
create table if not exists private.commercial_payment_releases (
 id uuid primary key default gen_random_uuid(),
 provider text not null check(provider in ('paystack','stripe')),
 scope text not null check(scope in ('subscription','freelancer')),
 merchant_id text not null check(length(merchant_id) between 4 and 100),
 mobile_money boolean not null default false check(not mobile_money or provider='paystack'),
 commission_bps integer not null check(commission_bps between 0 and 800),
 commercial_evidence text not null,
 legal_evidence text not null,
 merchant_evidence text not null,
 sandbox_evidence text not null,
 webhook_evidence text not null,
 refund_evidence text not null,
 prices_hash text not null check(prices_hash ~ '^[a-f0-9]{64}$'),
 key_hash text not null check(key_hash ~ '^[a-f0-9]{64}$'),
 approval_hash text not null check(approval_hash ~ '^[a-f0-9]{64}$'),
 staged_by uuid not null,
 staged_at timestamptz not null default now(),
 enabled_at timestamptz,
 enabled_by uuid,
 disabled_at timestamptz,
 check ((scope='subscription' and commission_bps=0) or (scope='freelancer' and commission_bps between 500 and 800)),
 check ((enabled_at is null)=(enabled_by is null))
);
create unique index if not exists commercial_payment_release_one_enabled on private.commercial_payment_releases(provider,scope) where enabled_at is not null and disabled_at is null;
-- Immutable marketplace provenance, written only on genuine accepted application.
-- No backfill or change to past jobs. Historical/non-marketplace jobs continue their
-- existing workflow; they are ineligible for the new split until separately reviewed.
create table if not exists private.commercial_job_origins (
 job_id uuid primary key,
 shop_id uuid not null,
 freelancer_id uuid not null,
 post_id uuid not null unique,
 application_id uuid not null unique,
 amount_minor bigint not null check(amount_minor between 100 and 100000000),
 currency text not null check(currency='GHS'),
 accepted_by uuid not null,
 accepted_at timestamptz not null default now()
);
-- Provider recipient aliases, not bank details. A human verifies ownership/KYC and
-- channel eligibility outside this app; never infer eligibility merely from an alias.
create table if not exists private.commercial_payment_recipients (
 id uuid primary key default gen_random_uuid(),
 provider text not null check(provider in ('paystack','stripe')),
 freelancer_id uuid not null,
 merchant_id text not null,
 destination text not null,
 evidence text not null,
 mobile_money boolean not null default false,
 verified_by uuid not null,
 verified_at timestamptz not null default now(),
 revoked_at timestamptz
);
create unique index if not exists commercial_payment_recipient_active on private.commercial_payment_recipients(provider,freelancer_id,merchant_id) where revoked_at is null;
create unique index if not exists commercial_payment_destination_active on private.commercial_payment_recipients(provider,merchant_id,destination) where revoked_at is null;
-- Checkout intents are one-time, tenant-bound and reference/transaction unique.
-- A claimed/uncertain payment is not retried under a new reference.
create table if not exists private.commercial_payment_intents (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique check(reference ~ '^sc-[0-9a-f-]{36}$'),
 request_key uuid not null,
 release_id uuid not null references private.commercial_payment_releases(id) on delete restrict,
 shop_id uuid not null,
 owner_id uuid not null,
 provider text not null check(provider in ('paystack','stripe')),
 kind text not null check(kind in ('subscription','freelancer')),
 plan text check(plan in ('pro','enterprise','academy')),
 cycle text check(cycle in ('monthly','annual')),
 period_start date,period_end date,
 job_id uuid,
 freelancer_id uuid,
 recipient_id uuid references private.commercial_payment_recipients(id) on delete restrict,
 destination text,
 currency text not null check(currency='GHS'),
 channel text not null check(channel in ('card','mobile_money')),
 amount_minor bigint not null check(amount_minor between 100 and 100000000),
 commission_minor bigint not null check(commission_minor between 0 and amount_minor),
 state text not null default 'claimed' check(state in ('claimed','checkout_ready','verified_review','exception_review','reconciled')),
 provider_session text,
 provider_transaction text,
 checkout_url text,
 processor_fee_minor bigint,
 created_at timestamptz not null default now(),
 verified_at timestamptz,
 review_at timestamptz,
 reviewed_by uuid,
 review_note text,
 unique(shop_id,request_key),
 unique(provider,provider_session),
 unique(provider,provider_transaction),
 check((kind='subscription' and plan is not null and cycle is not null and period_start is not null and period_end>period_start and job_id is null and freelancer_id is null and recipient_id is null and destination is null and commission_minor=0) or (kind='freelancer' and plan is null and cycle is null and period_start is null and period_end is null and job_id is not null and freelancer_id is not null and recipient_id is not null and destination is not null and commission_minor>0)),
 check(state not in ('verified_review','reconciled') or (verified_at is not null and provider_transaction is not null))
);
create unique index if not exists commercial_payment_one_job on private.commercial_payment_intents(job_id) where job_id is not null;
-- One unresolved subscription payment per studio. Prevent parallel plan/cycle
-- charges until finance has independently reviewed the outstanding payment.
create unique index if not exists commercial_payment_one_subscription on private.commercial_payment_intents(shop_id) where kind='subscription' and state<>'reconciled';
create table if not exists private.commercial_payment_exceptions (
 id uuid primary key default gen_random_uuid(),
 intent_id uuid references private.commercial_payment_intents(id) on delete restrict,
 provider_transaction text not null,
 provider text not null,
 event_digest text not null unique check(event_digest ~ '^[a-f0-9]{64}$'),
 category text not null check(category in ('refund','dispute')),
 recorded_at timestamptz not null default now()
);
revoke all on private.commercial_payment_releases,private.commercial_job_origins,private.commercial_payment_recipients,private.commercial_payment_intents,private.commercial_payment_exceptions from public,anon,authenticated,service_role;

-- An accepted job is immutable while an external checkout is unresolved.
-- Prior manual jobs remain unaffected. Provider-paid jobs retain their financial history.
create or replace function private.guard_commercial_job_payment() returns trigger language plpgsql security definer set search_path = pg_catalog, private, public as $$
begin
 if exists(select 1 from private.commercial_payment_intents where job_id=old.id) then
   if tg_op='DELETE' then raise exception 'Payment-bound jobs cannot be deleted'; end if;
   if new.shop_id is distinct from old.shop_id or new.freelancer_id is distinct from old.freelancer_id or new.cost is distinct from old.cost then
     raise exception 'Payment-bound job value and recipient cannot be changed';
   end if;
   if new.status is distinct from old.status and exists(select 1 from private.commercial_payment_intents where job_id=old.id and state<>'reconciled') then
     raise exception 'Resolve the outstanding payment before changing job status';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function private.guard_commercial_job_payment() from public,anon,authenticated,service_role;
drop trigger if exists commercial_payment_job_guard on public.freelance_jobs;
create trigger commercial_payment_job_guard before update or delete on public.freelance_jobs for each row execute function private.guard_commercial_job_payment();

commit;
