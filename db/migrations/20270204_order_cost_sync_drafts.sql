-- One explicit, numeric-only costing draft per verified owner and studio.
-- This is not a pending order and has no customer or order key.
create table public.order_cost_sync_drafts (
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  fields jsonb not null,
  primary key (shop_id, owner_id),
  check (
    jsonb_typeof(fields) = 'object'
    and fields ?& array['currency','fabric','labour','other','markup','manualPrice']
    and fields - array['currency','fabric','labour','other','markup','manualPrice'] = '{}'::jsonb
    and jsonb_typeof(fields->'currency') = 'string' and (fields->>'currency') ~ '^[A-Z]{3}$'
    and jsonb_typeof(fields->'fabric') = 'string' and (fields->>'fabric') ~ '^([0-9]{1,12}(\.[0-9]{0,4})?|\.[0-9]{1,4})?$'
    and jsonb_typeof(fields->'labour') = 'string' and (fields->>'labour') ~ '^([0-9]{1,12}(\.[0-9]{0,4})?|\.[0-9]{1,4})?$'
    and jsonb_typeof(fields->'other') = 'string' and (fields->>'other') ~ '^([0-9]{1,12}(\.[0-9]{0,4})?|\.[0-9]{1,4})?$'
    and (fields->'markup' = 'null'::jsonb or (jsonb_typeof(fields->'markup') = 'string' and (fields->>'markup') ~ '^([0-9]{1,12}(\.[0-9]{0,4})?|\.[0-9]{1,4})?$'))
    and (fields->'manualPrice' = 'null'::jsonb or (jsonb_typeof(fields->'manualPrice') = 'string' and (fields->>'manualPrice') ~ '^([0-9]{1,12}(\.[0-9]{0,4})?|\.[0-9]{1,4})?$'))
  )
);
alter table public.order_cost_sync_drafts enable row level security;
revoke all on public.order_cost_sync_drafts from public, anon;
grant select, insert, update, delete on public.order_cost_sync_drafts to authenticated;
create policy "owner costing drafts" on public.order_cost_sync_drafts
  for all to authenticated
  using (
    owner_id = auth.uid() and shop_id = public.current_shop_id() and public.current_role() = 'madam'
    and coalesce(nullif(current_setting('app.active_shop_id', true), '')::uuid, shop_id) = shop_id
    and exists (select 1 from public.studio_memberships m where m.shop_id = order_cost_sync_drafts.shop_id and m.user_id = auth.uid() and m.status = 'active' and m.role = 'madam')
    and exists (select 1 from public.shops s where s.id = order_cost_sync_drafts.shop_id and s.suspended_at is null)
  );
