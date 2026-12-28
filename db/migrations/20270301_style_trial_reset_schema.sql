-- Private, additive audit evidence for a single approved pilot batch reset.
-- No raw prompts, images, customer data or secrets are stored.
CREATE TABLE IF NOT EXISTS private.style_assist_trial_batch_reset_epoch (
  id smallint PRIMARY KEY CHECK(id=1),
  applied_at timestamptz NOT NULL,
  reason text NOT NULL CHECK(reason='approved_trial_visual_batch_rollout_v1')
);
CREATE TABLE IF NOT EXISTS private.style_assist_trial_batch_reset_baseline (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  epoch_id smallint NOT NULL REFERENCES private.style_assist_trial_batch_reset_epoch(id),
  window_no smallint NOT NULL CHECK(window_no BETWEEN 1 AND 3),
  used_before integer NOT NULL CHECK(used_before>=0),
  lifetime_before integer NOT NULL CHECK(lifetime_before>=0),
  previous_unassigned integer NOT NULL CHECK(previous_unassigned>=0)
);
ALTER TABLE private.style_assist_trial_batch_reset_epoch ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.style_assist_trial_batch_reset_baseline ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.style_assist_trial_batch_reset_epoch,private.style_assist_trial_batch_reset_baseline FROM public,anon,authenticated;
