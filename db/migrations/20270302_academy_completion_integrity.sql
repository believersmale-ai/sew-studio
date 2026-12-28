begin;
-- New observations and award type are prospective. Existing course history,
-- completion dates, certificate codes and historical documents stay intact.
alter table public.academy_progress
 add column video_participation_seconds integer not null default 0 check(video_participation_seconds>=0),
 add column video_last_observed_at timestamptz,
 add column video_last_position_seconds integer,
 add column completion_evidence text check(completion_evidence in ('reading_acknowledgement','video_participation','quiz_pass'));

alter table public.academy_certificates
 add column award_kind text not null default 'legacy' check(award_kind in ('legacy','participation','quiz_assessed')),
 add column lesson_count integer check(lesson_count>0),
 add column quiz_count integer check(quiz_count>=0),
 add constraint academy_certificates_evidence_check check(
   award_kind='legacy' or
   (lesson_count is not null and quiz_count is not null and quiz_count<=lesson_count and
     ((award_kind='participation' and quiz_count=0) or (award_kind='quiz_assessed' and quiz_count>0)))
 );
commit;
