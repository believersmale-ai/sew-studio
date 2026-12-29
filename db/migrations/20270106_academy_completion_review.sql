BEGIN;
CREATE TABLE private.academy_completion_reviews (
 program_id uuid NOT NULL REFERENCES public.training_programs(id) ON DELETE CASCADE,
 trainee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 programme_completed boolean NOT NULL DEFAULT false,
 practical_competencies_verified boolean NOT NULL DEFAULT false,
 review_note text NOT NULL CHECK(length(trim(review_note)) BETWEEN 1 AND 5000),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(program_id,trainee_id)
);
REVOKE ALL ON private.academy_completion_reviews FROM public;
COMMIT;
