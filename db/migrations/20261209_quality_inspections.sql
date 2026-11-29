begin;
create table private.order_quality_inspections (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 inspector_id uuid references auth.users(id) on delete set null,
 inspector_name text not null,
 checks jsonb not null,
 outcome text not null check(outcome in ('passed','rework')),
 notes text not null default '',
 created_at timestamptz not null default now()
);
revoke all on private.order_quality_inspections from public;
create index on private.order_quality_inspections(order_id,created_at desc);
commit;
