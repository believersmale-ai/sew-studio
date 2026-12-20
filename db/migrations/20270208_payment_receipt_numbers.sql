-- Keep issued legacy references intact. Only new positive payments get a number.
alter table public.payments add column if not exists receipt_number text;
alter table public.payments add column if not exists receipt_currency text;

create table if not exists private.payment_receipt_counters (
  shop_id uuid not null references public.shops(id) on delete cascade,
  receipt_year integer not null,
  last_number bigint not null check (last_number > 0),
  primary key (shop_id, receipt_year)
);
revoke all on private.payment_receipt_counters from public;

create or replace function private.assign_payment_receipt()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
declare
  studio_id uuid;
  studio_currency text;
  issued_year integer;
  issued_number bigint;
begin
  new.receipt_number := null;
  new.receipt_currency := null;
  if new.amount <= 0 then return new; end if;

  select o.shop_id, coalesce(cfg.currency, s.currency)
    into studio_id, studio_currency
    from public.orders o join public.shops s on s.id = o.shop_id
    left join public.settings cfg on cfg.shop_id = s.id
   where o.id = new.order_id;
  if studio_id is null then return new; end if;

  -- Number by issue year (UTC), not the editable/business payment date.
  issued_year := extract(year from statement_timestamp() at time zone 'UTC')::integer;
  insert into private.payment_receipt_counters as counter (shop_id, receipt_year, last_number)
    values (studio_id, issued_year, 1)
    on conflict (shop_id, receipt_year) do update set last_number = counter.last_number + 1
    returning last_number into issued_number;
  new.receipt_number := 'RCPT-' || issued_year || '-' ||
    repeat('0', greatest(0, 5 - length(issued_number::text))) || issued_number;
  if studio_currency ~ '^[A-Z]{3}$' then new.receipt_currency := studio_currency; end if;
  return new;
end;
$$;
revoke all on function private.assign_payment_receipt() from public;

drop trigger if exists assign_payment_receipt on public.payments;
create trigger assign_payment_receipt before insert on public.payments
for each row execute function private.assign_payment_receipt();
