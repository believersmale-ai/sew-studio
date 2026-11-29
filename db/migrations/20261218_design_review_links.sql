begin;
create table private.design_review_links (
 token_hash text primary key,
 order_id uuid not null references public.orders(id) on delete cascade,
 issued_by uuid not null,
 design_snapshot text not null,
 image_snapshot text,
 expires_at timestamptz not null default now()+interval '48 hours',
 used_at timestamptz,
 revoked_at timestamptz
);
create index on private.design_review_links(order_id);
alter table private.order_design_decisions add column source text not null default 'studio_recorded' check(source in ('studio_recorded','private_link'));
revoke all on private.design_review_links from public;
commit;
