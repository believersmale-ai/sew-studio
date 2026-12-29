begin;
alter table private.academy_materials add column audience text;
update private.academy_materials set audience=case when program_id is not null then 'trainer' else 'session' end;
alter table private.academy_materials alter column audience set not null;
alter table private.academy_materials add constraint academy_material_audience_check check ((program_id is not null and audience in ('trainer','training','assignment','pattern','booklet')) or (training_id is not null and audience='session'));
commit;