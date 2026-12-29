begin;
-- Existing reservations are not retroactively assigned expiry. Only opt-in,
-- newly created Paystack orders that have never initialized may expire.
alter table public.rtw_orders add column if not exists reservation_expires_at timestamptz;
alter table public.rtw_orders add column if not exists reservation_released_at timestamptz;
alter table public.rtw_orders add column if not exists payment_init_started_at timestamptz;
alter table public.rtw_orders add column if not exists payment_checkout_url text;
create index if not exists rtw_unstarted_reservations on public.rtw_orders(shop_id,product_id,variant_id,reservation_expires_at)
 where status='Pending payment' and payment_status='Unpaid' and payment_method='paystack'
 and payment_reference is null and payment_init_started_at is null and reservation_released_at is null;
create or replace function private.rtw_expire_unstarted(p_shop uuid,p_product uuid,p_variant uuid,p_order uuid default null)
returns integer language plpgsql set search_path=pg_catalog,public as $$
declare o record; released integer:=0;
begin
 for o in select id,quantity from public.rtw_orders
 where shop_id=p_shop and product_id=p_product and variant_id=p_variant and (p_order is null or id=p_order)
 and status='Pending payment' and payment_status='Unpaid' and payment_method='paystack'
 and payment_reference is null and payment_init_started_at is null and reservation_released_at is null
 and reservation_expires_at<=now() order by id for update
 loop
  perform set_config('rtw.stock_reason','Expired unstarted online reservation',true);
  update public.rtw_variants v set stock=v.stock+o.quantity from public.rtw_products p
  where v.id=p_variant and v.product_id=p.id and p.id=p_product and p.shop_id=p_shop;
  if not found then raise exception 'Reservation stock cannot be restored'; end if;
  update public.rtw_orders set status='Cancelled',reservation_released_at=now(),updated_at=now() where id=o.id and shop_id=p_shop;
  released:=released+1;
 end loop;
 return released;
end $$;
revoke all on function private.rtw_expire_unstarted(uuid,uuid,uuid,uuid) from public;
commit;
