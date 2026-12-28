begin;

-- Never delete or rewrite historical enrolments, units, progress or certificates.
-- Existing Academy-wide assignments remain readable only for their own enrolled
-- apprentice and managers in their own studio. New assignments are studio-only.
create or replace function private.check_active_curriculum_assignment() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.program_id is null then return new; end if;
  if tg_op='UPDATE' then
    if new.program_id is not distinct from old.program_id and new.shop_id is not distinct from old.shop_id then return new; end if;
  end if;
  if not exists(select 1 from public.training_programs p where p.id=new.program_id
    and p.shop_id=new.shop_id and p.withdrawn_at is null
    and exists(select 1 from public.competency_units u where u.program_id=p.id and u.shop_id=p.shop_id) for share) then
    raise exception 'Choose an available studio apprenticeship programme' using errcode='23514';
  end if;
  return new;
end; $$;

drop policy "studio members can view academy programmes" on public.training_programs;
create policy "studio members can view academy programmes"
 on public.training_programs for select to authenticated using (
 shop_id is null and exists(select 1 from public.profiles p
 where p.program_id=training_programs.id and p.shop_id=public.current_shop_id()
 and p.role='trainee' and p.is_active and
 (public.current_role() in ('madam','trainer') or p.id=auth.uid()))
 );
drop policy "studio members can view academy competency units" on public.competency_units;
create policy "studio members can view academy competency units"
 on public.competency_units for select to authenticated using (
 shop_id is null and exists(select 1 from public.training_programs p where p.id=program_id and p.shop_id is null)
 );
commit;
