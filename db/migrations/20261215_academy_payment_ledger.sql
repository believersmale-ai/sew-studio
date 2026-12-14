begin;
alter table private.subscription_payments drop constraint if exists subscription_payments_plan_check;
alter table private.subscription_payments add constraint subscription_payments_plan_check check(plan in ('pro','enterprise','academy'));
commit;
