-- Additive inventory enhancements. Historical quantities, prices, movements and
-- order cost estimates remain unchanged. Changes from new activity are audited.
alter table public.inventory_items add column if not exists variant_group text;
alter table public.inventory_items add column if not exists variant_color text;
alter table public.inventory_items add column if not exists variant_size text;
alter table public.inventory_items add column if not exists width_inches numeric(9,3) check(width_inches > 0 and width_inches <= 1000);
alter table public.inventory_movements add column if not exists reversal_of uuid references public.inventory_movements(id);
alter table public.inventory_movements add column if not exists recorded_by uuid references public.profiles(id);
alter table public.inventory_movements add column if not exists stocktake_expected numeric(14,3);
alter table public.inventory_movements add column if not exists stocktake_counted numeric(14,3);
alter table public.orders add column if not exists customer_supplied_fabric boolean;
alter table public.accra_run_items add column if not exists inventory_item_id uuid references public.inventory_items(id) on delete set null;
create index if not exists inventory_variant_group_idx on public.inventory_items(shop_id,variant_group);
create index if not exists inventory_reversal_idx on public.inventory_movements(reversal_of) where reversal_of is not null;
create unique index if not exists inventory_market_run_pending_unique on public.accra_run_items(shop_id,trip_id,inventory_item_id) where inventory_item_id is not null and not obtained;
-- RLS at the database boundary as well as explicit shop predicates in all routes.
alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;
do $$ declare t text; begin
 foreach t in array array['inventory_items', 'inventory_movements'] loop
  execute format('drop policy if exists inventory_studio_scope on public.%I',t);
  execute format('create policy inventory_studio_scope on public.%I for all to authenticated using (shop_id=public.current_shop_id()) with check (shop_id=public.current_shop_id())',t);
 end loop;
end $$;
-- Fabric photo capability is separately gated by configuration and legal review.
-- Only the request route can access bytes after authorizing the tenant.
create table if not exists private.inventory_item_photos(
 item_id uuid primary key references public.inventory_items(id) on delete cascade,
 shop_id uuid not null references public.shops(id) on delete cascade,
 content bytea not null check(octet_length(content)<=262144),
 updated_at timestamptz not null default now()
);
revoke all on private.inventory_item_photos from public,authenticated,anon;
create table if not exists public.inventory_preferences(
 shop_id uuid primary key references public.shops(id) on delete cascade,
 sku_prefix text not null check(sku_prefix ~ '^[A-Z][A-Z0-9]{0,11}$')
);
alter table public.inventory_preferences enable row level security;
drop policy if exists inventory_preferences_scope on public.inventory_preferences;
create policy inventory_preferences_scope on public.inventory_preferences for all to authenticated using(shop_id=public.current_shop_id()) with check(shop_id=public.current_shop_id());
