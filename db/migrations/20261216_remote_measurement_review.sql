begin;
create table private.remote_measurement_reviews (
 id uuid primary key,
 customer_id uuid not null references public.customers(id) on delete cascade,
 recorded_by uuid not null,
 measurements jsonb not null,
 unit text not null check(unit in ('cm','in')),
 source text not null check(length(source) between 1 and 1000),
 status text not null default 'pending' check(status in ('pending','reviewed','correction_requested')),
 review_note text,
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create index on private.remote_measurement_reviews(customer_id,created_at desc);
revoke all on private.remote_measurement_reviews from public;
commit;
