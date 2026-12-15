begin;
-- Manual staff can receive work without becoming a second primary profile.
-- Keep completed work/history on removal; never expose the linked account ID.
alter table private.manual_staff_roster add column removed_at timestamptz;
alter table private.manual_staff_roster add constraint manual_staff_roster_shop_id_key unique(shop_id,id);

alter table public.tasks add column manual_staff_id uuid, add column manual_staff_name text;
alter table public.tasks add constraint tasks_manual_staff_same_shop_fkey
 foreign key(shop_id,manual_staff_id) references private.manual_staff_roster(shop_id,id)
 on delete set null (manual_staff_id);
alter table public.tasks add constraint tasks_single_assignee_check
 check (manual_staff_id is null or staff_id is null);
alter table public.tasks add constraint tasks_manual_staff_no_grading_check
 check (manual_staff_id is null or
   (competency_unit_id is null and max_score is null and score is null and graded_by_id is null and graded_at is null and feedback is null));
create index tasks_manual_staff_idx on public.tasks(shop_id,manual_staff_id) where manual_staff_id is not null;

-- The server resolves names from the roster, never from the client. Even a
-- direct authenticated SQL statement cannot assign manual staff as a worker.
create function private.guard_manual_staff_task_assignment() returns trigger
language plpgsql security definer set search_path=pg_catalog, public, private as $$
begin
 if TG_OP='UPDATE' and NEW.manual_staff_id is not distinct from OLD.manual_staff_id
   and NEW.shop_id is not distinct from OLD.shop_id then
   NEW.manual_staff_name:=OLD.manual_staff_name;
   return NEW;
 end if;
 if (TG_OP='UPDATE' or NEW.manual_staff_id is not null) and auth.uid() is not null
   and public.current_role() is distinct from 'madam' then
   raise exception 'Only the studio owner may change manual staff assignments';
 end if;
 if NEW.manual_staff_id is null then
   NEW.manual_staff_name:=null;
 else
   select r.full_name into NEW.manual_staff_name from private.manual_staff_roster r
    where r.id=NEW.manual_staff_id and r.shop_id=NEW.shop_id and r.removed_at is null
    for share;
   if not found then raise exception 'Manual staff entry is not active in this studio'; end if;
 end if;
 return NEW;
end;
$$;
create trigger guard_manual_staff_task_assignment
 before insert or update of manual_staff_id,manual_staff_name,shop_id on public.tasks
 for each row execute function private.guard_manual_staff_task_assignment();
revoke all on function private.guard_manual_staff_task_assignment() from public,anon,authenticated;
-- Assigned manual staff tasks must never become public freelance job posts.
create or replace function public.sync_task_job_post() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  eligible boolean;
begin
  eligible := new.staff_id is null and new.manual_staff_id is null
          and new.status <> 'Done'
          and new.competency_unit_id is null
          and new.max_score is null;
  if eligible then
    insert into public.freelance_job_posts (shop_id, task_id, task_description, due_date, status)
    values (new.shop_id, new.id, new.title, new.due_date, 'Open')
    on conflict (task_id) do update
      set task_description = excluded.task_description,
          due_date = excluded.due_date,
          status = case when public.freelance_job_posts.status = 'Paused' then 'Open'
                        else public.freelance_job_posts.status end,
          updated_at = now();
  else
    update public.freelance_job_posts
       set status = 'Paused', updated_at = now()
     where task_id = new.id and status = 'Open';
  end if;
  return null;
end;
$$;

commit;
