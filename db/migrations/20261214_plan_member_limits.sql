create table if not exists private.plan_member_limits (
 plan text primary key check(plan in ('trial','pro','enterprise')),
 max_members integer check(max_members between 1 and 100000),
 updated_by text not null,
 updated_at timestamptz not null default now()
);
alter table public.shops add column if not exists member_limit_override integer check(member_limit_override between 1 and 100000);
revoke all on private.plan_member_limits from public;
