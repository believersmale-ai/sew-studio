begin;
create table private.academy_materials (
 id uuid primary key default gen_random_uuid(),
 program_id uuid references public.training_programs(id) on delete cascade,
 training_id uuid references public.system_public_trainings(id) on delete cascade,
 title text not null,
 mime text not null check(mime in ('application/pdf','video/mp4')),
 bytes bytea not null check(octet_length(bytes) between 1 and 20971520),
 created_at timestamptz not null default now(),
 check(num_nonnulls(program_id,training_id)=1),
 check(program_id is null or mime='application/pdf')
);
revoke all on private.academy_materials from public;
commit;