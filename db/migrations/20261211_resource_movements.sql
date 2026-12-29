begin;
create table private.studio_resource_movements (
 id uuid primary key, resource_id uuid not null references private.studio_resource_register(id) on delete cascade,
 action text not null check(action in ('reuse','disposal','payment')),
 quantity numeric(14,3) not null check(quantity>0),
 note text not null check(length(note) between 1 and 500),
 created_at timestamptz not null default now()
);
revoke all on private.studio_resource_movements from public;
create index on private.studio_resource_movements(resource_id,created_at);
commit;
