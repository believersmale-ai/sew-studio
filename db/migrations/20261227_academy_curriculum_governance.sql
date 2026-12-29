begin;
revoke insert, update, delete on public.training_programs, public.competency_units from authenticated, anon;
create table private.curriculum_recommendations (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops(id) on delete cascade,
 program_id uuid not null references public.training_programs(id) on delete cascade,
 trainer_id uuid not null,
 recommendation text not null check(char_length(recommendation) between 10 and 3000),
 created_at timestamptz not null default now()
);
revoke all on private.curriculum_recommendations from public;
alter table public.training_programs alter column created_by_id drop not null;
commit;