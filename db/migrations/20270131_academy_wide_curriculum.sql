begin;

-- NULL is the Academy-wide scope, not an unassigned studio. Existing rows
-- retain their original shop and are already published.
alter table public.training_programs alter column shop_id drop not null;
alter table public.competency_units alter column shop_id drop not null;

-- Shared content is read-only to studio members. Keep the existing same-shop
-- policies intact and add only the published Academy-wide rows.
create policy "studio members can view academy programmes"
 on public.training_programs for select to authenticated
 using (shop_id is null and public.current_shop_id() is not null);
create policy "studio members can view academy competency units"
 on public.competency_units for select to authenticated
 using (shop_id is null and public.current_shop_id() is not null
   and exists (select 1 from public.training_programs p where p.id=program_id and p.shop_id is null));

-- Enforce matching scope for all new or changed competency units; do not
-- rewrite existing assignments or competency IDs.
create function private.check_curriculum_unit_scope() returns trigger
 language plpgsql set search_path=public,pg_catalog as $$
 begin
   if not exists(select 1 from public.training_programs p
                 where p.id=new.program_id and p.shop_id is not distinct from new.shop_id) then
     raise exception 'Competency unit and programme scope must match' using errcode='23514';
   end if;
   return new;
 end;
 $$;
create trigger check_curriculum_unit_scope
 before insert or update of shop_id,program_id on public.competency_units
 for each row execute function private.check_curriculum_unit_scope();

-- Drafts are never public curriculum records and cannot be enrolled in,
-- assigned, or referenced by assessments/materials. Only the system Academy
-- admin API uses this private table. Publication moves the draft atomically.
create table private.academy_curriculum_drafts (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid references public.shops(id) on delete cascade,
 name text not null check(char_length(name) between 1 and 150),
 level text not null default '' check(char_length(level)<=80),
 duration_weeks integer check(duration_weeks between 1 and 520),
 description text not null default '' check(char_length(description)<=3000),
 units jsonb not null default '[]'::jsonb check(jsonb_typeof(units)='array' and jsonb_array_length(units)<=100),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
revoke all on private.academy_curriculum_drafts from public, anon, authenticated;
commit;
