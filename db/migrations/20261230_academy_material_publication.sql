begin;
alter table private.academy_materials add column withdrawn_at timestamptz;
alter table private.academy_materials add column revision integer not null default 1;
commit;