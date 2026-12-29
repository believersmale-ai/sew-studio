begin;
create table private.order_design_decisions (
 id uuid primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 recorded_by uuid not null,
 design_snapshot text not null,
 image_snapshot text,
 decision text not null check(decision in ('approved','changes_requested')),
 evidence text not null check(length(evidence) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index on private.order_design_decisions(order_id,created_at desc);
revoke all on private.order_design_decisions from public;
commit;
