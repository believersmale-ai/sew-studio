begin;
create table private.international_receipt_matches (
 receipt_id uuid primary key references private.international_receipts(id) on delete cascade,
 payment_id uuid not null unique references public.payments(id) on delete restrict,
 confirmed_currency text not null check(confirmed_currency ~ '^[A-Z]{3}$'),
 confirmed_amount numeric(20,2) not null,
 matched_by uuid not null,
 evidence text not null check(length(evidence) between 1 and 500),
 created_at timestamptz not null default now()
);
revoke all on private.international_receipt_matches from public;
commit;
