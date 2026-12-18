begin;

-- Online courses are independent of studio curricula. Preserve all IDs, content,
-- enrolments and publication status. Match the six named courses (or their
-- descriptive title/slug prefixes), and keep other courses in their prior order.
with ranked as (
  select id, row_number() over (order by
    case
      when lower(trim(title)) ~ '^start[[:space:]:–—-]+tools([[:space:]:–—-]|$)' or slug ~ '^start-tools(-|$)' then 2
      when lower(trim(title)) ~ '^run[[:space:]:–—-]+tools([[:space:]:–—-]|$)' or slug ~ '^run-tools(-|$)' then 4
      when lower(trim(title)) ~ '^grow[[:space:]:–—-]+tools([[:space:]:–—-]|$)' or slug ~ '^grow-tools(-|$)' then 6
      when lower(trim(title)) ~ '^start([[:space:]:–—-]|$)' or slug ~ '^start(-|$)' then 1
      when lower(trim(title)) ~ '^run([[:space:]:–—-]|$)' or slug ~ '^run(-|$)' then 3
      when lower(trim(title)) ~ '^grow([[:space:]:–—-]|$)' or slug ~ '^grow(-|$)' then 5
      else 7 end, sort_order, created_at desc, id) - 1 as position
  from public.academy_courses
)
update public.academy_courses c set sort_order=r.position from ranked r where c.id=r.id;

alter table public.training_programs add column withdrawn_at timestamptz;
-- Only these exact Academy-wide curriculum names; no online course, studio
-- programme, draft, unit, enrolment, assessment or certificate is deleted.
update public.training_programs set withdrawn_at=now()
where shop_id is null and upper(btrim(name)) in ('START','RUN','GROW');

-- A shared suggestion is not an enrolment target. Studios receive their own
-- independent programme and competency IDs when copying a template.
create table private.academy_curriculum_templates (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(name) between 1 and 150),
 level text not null check(char_length(level) between 1 and 80),
 duration_weeks integer not null check(duration_weeks between 1 and 520),
 description text not null default '' check(char_length(description)<=3000),
 units jsonb not null check(jsonb_typeof(units)='array' and jsonb_array_length(units) between 1 and 100),
 created_at timestamptz not null default now(),
 withdrawn_at timestamptz
);
revoke all on private.academy_curriculum_templates from public, anon, authenticated;
alter table public.training_programs add column origin_template_id uuid references private.academy_curriculum_templates(id);
alter table public.training_programs add column template_revision integer not null default 1;

insert into private.academy_curriculum_templates(id,name,level,duration_weeks,description,units) values
('8c10c23e-fa0e-4e48-a286-6248034e9bb1','Sewing apprenticeship','Foundation',24,
 'Suggested practical pathway from workshop safety to independent garment construction. Adapt the duration, teaching sequence and assessment standards to your studio.',
 '[{"title":"Workshop safety and sewing tools","outcomes":"Identify tools, maintain equipment and demonstrate safe machine operation.","criteria":"Prepare a safe workstation and stitch controlled straight and curved seams."},{"title":"Measurements and fabric preparation","outcomes":"Record accurate measurements, identify grain and prepare fabric.","criteria":"Complete a measurement chart and lay out fabric with correct grain and allowances."},{"title":"Basic pattern drafting and cutting","outcomes":"Draft and adapt basic blocks; mark and cut accurately.","criteria":"Produce a basic skirt or bodice pattern and cut matching pieces."},{"title":"Garment construction","outcomes":"Construct seams, darts, hems, closures and basic garments.","criteria":"Assemble a wearable garment with secure seams and accurate dimensions."},{"title":"Fitting and alterations","outcomes":"Conduct a fitting, identify fit problems and make appropriate adjustments.","criteria":"Document a fitting and correct the identified problem."},{"title":"Finishing and quality control","outcomes":"Press, finish and inspect garments against agreed specifications.","criteria":"Submit a clean, well-finished garment with a quality checklist."},{"title":"Studio practice and final project","outcomes":"Plan work, communicate with customers and calculate basic material and labour needs.","criteria":"Complete an independent project with a work record, time and cost estimate."}]'),
('8c10c23e-fa0e-4e48-a286-6248034e9bb2','Garment construction masterclass','Intermediate',4,
 'Suggested short practical masterclass for experienced sewists. Adapt the garment, techniques and project requirements to your studio.',
 '[{"title":"Precision pattern adjustment","outcomes":"Assess fit, modify a pattern and test corrections in a sample.","criteria":"Present a corrected pattern and a fitted sample."},{"title":"Advanced assembly techniques","outcomes":"Apply appropriate interfacing, shaping, closures and seam finishes.","criteria":"Construct samples and demonstrate accurate alignment and secure assembly."},{"title":"Professional fitting and finishing","outcomes":"Refine fit, pressing and finish for a consistent professional result.","criteria":"Complete a fit review and inspection against a quality checklist."},{"title":"Final garment and portfolio","outcomes":"Plan and deliver a finished garment and document the construction process.","criteria":"Present the garment, process notes and a practical self-evaluation."}]');

-- Serialize assignments against withdrawal. Unchanged enrolments remain valid
-- and can complete their existing learning. This guards every assignment path.
create function private.check_active_curriculum_assignment() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.program_id is null then return new; end if;
  if tg_op='UPDATE' then
    if new.program_id is not distinct from old.program_id and new.shop_id is not distinct from old.shop_id then return new; end if;
  end if;
  if not exists(select 1 from public.training_programs p where p.id=new.program_id
    and (p.shop_id is null or p.shop_id=new.shop_id) and p.withdrawn_at is null for share) then
    raise exception 'Curriculum is withdrawn or unavailable' using errcode='23514';
  end if;
  return new;
end; $$;
revoke all on function private.check_active_curriculum_assignment() from public;
create trigger check_active_curriculum_assignment before insert or update of program_id,shop_id on public.profiles
for each row execute function private.check_active_curriculum_assignment();

-- Shared withdrawn rows are visible only to studios that already have an
-- enrolled member. This retains cohort history and prevents global browsing.
drop policy "studio members can view academy programmes" on public.training_programs;
create policy "studio members can view academy programmes"
 on public.training_programs for select to authenticated using (
 shop_id is null and public.current_shop_id() is not null and
 (withdrawn_at is null or exists(select 1 from public.profiles p
   where p.program_id=training_programs.id and p.shop_id=public.current_shop_id()))
 );
commit;
