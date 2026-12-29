begin;
create table if not exists private.studio_cash_expenses (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops(id) on delete cascade,
 created_by uuid references auth.users(id) on delete set null,
 spent_on date not null,
 category text not null check(category in ('Materials','Labour','Rent','Utilities','Transport','Equipment','Other')),
 description text not null check(length(description) between 1 and 500),
 amount numeric(14,2) not null check(amount>0),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 created_at timestamptz not null default now()
);
revoke all on private.studio_cash_expenses from public;
create index if not exists studio_cash_expenses_shop_date on private.studio_cash_expenses(shop_id,spent_on desc);
commit;
