begin;
create table private.bespoke_shipments (
 id uuid primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 courier text not null check(length(courier) between 1 and 120),
 tracking_reference text not null check(length(tracking_reference) between 1 and 200),
 destination_country text not null check(length(destination_country) between 1 and 100),
 created_by uuid not null,
 created_at timestamptz not null default now()
);
create table private.bespoke_shipment_events (
 id uuid primary key,
 shipment_id uuid not null references private.bespoke_shipments(id) on delete cascade,
 status text not null check(status in ('prepared','dispatched','in_transit','customs','delivered','exception','returned')),
 note text not null check(length(note) between 1 and 1000),
 recorded_by uuid not null,
 created_at timestamptz not null default now()
);
create index on private.bespoke_shipments(order_id);
create index on private.bespoke_shipment_events(shipment_id,created_at desc);
revoke all on private.bespoke_shipments,private.bespoke_shipment_events from public;
commit;
