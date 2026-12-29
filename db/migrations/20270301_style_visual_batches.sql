-- A trial's existing monthly sketch counter now counts visual batches, one
-- unit per explicit Generate visual designs action (or standalone sketch).
-- Do not rewrite prior image/lifetime counters: old attempts remain spent.
-- Every actual child request still consumes the existing platform/day budget.
CREATE TABLE private.style_assist_visual_batches (
  id uuid PRIMARY KEY,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_revision uuid NOT NULL,
  window_no integer NOT NULL CHECK (window_no BETWEEN 1 AND 3),
  max_images integer NOT NULL CHECK (max_images BETWEEN 1 AND 3),
  allowed_hashes text[] NOT NULL DEFAULT ARRAY[]::text[] CHECK (cardinality(allowed_hashes) <= 3),
  attempted_mask integer NOT NULL DEFAULT 0 CHECK (attempted_mask BETWEEN 0 AND 7),
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
REVOKE ALL ON private.style_assist_visual_batches FROM public, anon, authenticated;
