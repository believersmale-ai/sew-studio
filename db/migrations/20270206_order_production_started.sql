-- Track actual transitions without inventing start dates for legacy orders.
alter table public.orders add column if not exists production_started_at timestamptz;

create or replace function public.track_order_production_started()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('Enquiry','Quoted','Consultation','Confirmed','Deposit Paid') then
    new.production_started_at := null;
  elsif tg_op = 'INSERT' then
    if new.status in ('In Production','Fitting','Alterations','Ready') then
      new.production_started_at := statement_timestamp();
    else
      new.production_started_at := null;
    end if;
  elsif old.production_started_at is not null then
    new.production_started_at := old.production_started_at;
  elsif old.status in ('Enquiry','Quoted','Consultation','Confirmed','Deposit Paid')
     and new.status in ('In Production','Fitting','Alterations','Ready') then
    new.production_started_at := statement_timestamp();
  else
    new.production_started_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists track_order_production_started on public.orders;
create trigger track_order_production_started
before insert or update of status, production_started_at on public.orders
for each row execute function public.track_order_production_started();
