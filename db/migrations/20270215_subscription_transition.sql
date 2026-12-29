begin;
alter table public.shops add column if not exists subscription_ends_at timestamptz;
alter table public.shops add column if not exists subscription_payment_id bigint references private.subscription_payments(id);
alter table public.shop_plan_requests drop constraint if exists shop_plan_requests_requested_plan_check;
alter table public.shop_plan_requests add constraint shop_plan_requests_requested_plan_check check(requested_plan in ('starter','pro','enterprise'));
alter table private.subscription_payments drop constraint if exists subscription_payments_plan_check;
alter table private.subscription_payments add constraint subscription_payments_plan_check check(plan in ('starter','pro','enterprise','academy'));
alter table private.plan_member_limits drop constraint if exists plan_member_limits_plan_check;
alter table private.plan_member_limits add constraint plan_member_limits_plan_check check(plan in ('trial','starter','pro','enterprise'));
-- No existing trial dates, subscription assignments, or prices are modified.
commit;
