-- Optional private, owner-scoped design documents. No order, inventory, or
-- finance records are created or changed by saving a design.
create table public.studio_design_plans (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  linked_order_id uuid references public.orders(id) on delete set null,
  revision uuid not null default gen_random_uuid(),
  document jsonb not null check (jsonb_typeof(document) = 'object' and octet_length(document::text) <= 950000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index studio_design_plans_owner_idx on public.studio_design_plans(shop_id, owner_id, updated_at desc);
alter table public.studio_design_plans enable row level security;
revoke all on public.studio_design_plans from public, anon;
grant select, insert, update on public.studio_design_plans to authenticated;
create policy "owner design plans" on public.studio_design_plans
  for all to authenticated
  using (
    owner_id = auth.uid() and shop_id = public.current_shop_id() and public.current_role() = 'madam'
    and coalesce(nullif(current_setting('app.active_shop_id', true), '')::uuid, shop_id) = shop_id
    and exists (select 1 from public.studio_memberships m where m.shop_id = studio_design_plans.shop_id and m.user_id = auth.uid() and m.status = 'active' and m.role = 'madam')
    and exists (select 1 from public.shops s where s.id = studio_design_plans.shop_id and s.suspended_at is null)
  )
  with check (
    owner_id = auth.uid() and shop_id = public.current_shop_id() and public.current_role() = 'madam'
    and coalesce(nullif(current_setting('app.active_shop_id', true), '')::uuid, shop_id) = shop_id
    and exists (select 1 from public.studio_memberships m where m.shop_id = studio_design_plans.shop_id and m.user_id = auth.uid() and m.status = 'active' and m.role = 'madam')
    and exists (select 1 from public.shops s where s.id = studio_design_plans.shop_id and s.suspended_at is null)
    and (linked_order_id is null or exists (select 1 from public.orders o where o.id = studio_design_plans.linked_order_id and o.shop_id = studio_design_plans.shop_id))
  );
