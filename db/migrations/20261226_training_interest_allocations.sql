begin;
create table private.training_interest_allocations (
 interest_id uuid not null references private.training_interest(id) on delete cascade,
 training_id uuid not null references public.system_public_trainings(id) on delete cascade,
 attendance text not null default 'pending' check(attendance in ('pending','present','absent')),
 created_at timestamptz not null default now(),
 primary key(interest_id,training_id)
);
revoke all on private.training_interest_allocations from public;
commit;