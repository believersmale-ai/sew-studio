begin;
create table private.expense_unlink_audit (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops(id),
 movement_id uuid not null,
 expense_id uuid not null,
 actor_id uuid not null,
 reason text not null check(length(reason) between 1 and 500),
 created_at timestamptz not null default now()
);
revoke all on private.expense_unlink_audit from public;
commit;
