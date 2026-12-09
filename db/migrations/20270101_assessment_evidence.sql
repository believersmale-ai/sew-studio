begin;
create table private.academy_assessment_evidence (
 assessment_id uuid not null, trainee_id uuid not null,
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
 bytes bytea not null check(octet_length(bytes) between 1 and 5242880),
 primary key(assessment_id,trainee_id),
 foreign key(assessment_id,trainee_id) references private.academy_assessment_results(assessment_id,trainee_id) on delete cascade
);
revoke all on private.academy_assessment_evidence from public;
commit;