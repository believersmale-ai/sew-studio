-- Learning-only drawings and practice measurements. There is deliberately no
-- foreign key to customers, orders, invoices or the production planner.
begin;
create table private.academy_practice_designs (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('exercise','practice')),
 state text not null check(state in ('draft','published','submitted','changes','reviewed')),
 source_exercise_id uuid references private.academy_practice_designs(id) on delete set null,
 document jsonb not null check(jsonb_typeof(document)='object' and octet_length(document::text)<=950000),
 feedback text not null default '' check(length(feedback)<=3000),
 reviewer_id uuid references auth.users(id) on delete set null,
 revision uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((kind='exercise' and state in ('draft','published') and source_exercise_id is null) or (kind='practice' and state in ('draft','submitted','changes','reviewed')))
);
create index academy_practice_author on private.academy_practice_designs(shop_id,author_id,updated_at desc);
create index academy_practice_state on private.academy_practice_designs(shop_id,kind,state,updated_at desc);
revoke all on private.academy_practice_designs from public, anon, authenticated, service_role;
commit;
