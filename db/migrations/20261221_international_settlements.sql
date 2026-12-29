begin;
create table private.international_quotes (
 id uuid primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 base_currency text not null check(base_currency ~ '^[A-Z]{3}$'),
 amount numeric(14,2) not null check(amount>0),
 rate numeric(16,8) not null check(rate>0),
 reference text not null check(length(reference) between 1 and 500),
 recorded_by uuid not null,
 created_at timestamptz not null default now()
);
create table private.international_receipts (
 id uuid primary key,
 quote_id uuid not null references private.international_quotes(id) on delete cascade,
 amount numeric(14,2) not null check(amount>0),
 rate numeric(16,8) not null check(rate>0),
 fee numeric(14,2) not null check(fee>=0 and fee<=round(amount*rate,2)),
 reference text not null check(length(reference) between 1 and 500),
 recorded_by uuid not null,
 created_at timestamptz not null default now()
);
create index on private.international_quotes(order_id);
create index on private.international_receipts(quote_id);
revoke all on private.international_quotes,private.international_receipts from public;
commit;
