-- Apply only with the approved one-time visual batch launch. The single
-- marker and studio baselines make retries safe; never reset raw historical,
-- paid, standalone-text or actual shared provider-usage counters.
BEGIN;
SELECT pg_advisory_xact_lock(87312036);
DO $reset$
DECLARE
  cutoff timestamptz := clock_timestamp();
  eligible record;
  total_before integer;
  current_before integer;
  lifetime_before integer;
  carry_before integer;
BEGIN
  INSERT INTO private.style_assist_trial_batch_reset_epoch(id,applied_at,reason)
  VALUES(1,cutoff,'approved_trial_visual_batch_rollout_v1')
  ON CONFLICT(id) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;

  -- Match trialSketchWindow: UTC calendar anniversaries from original
  -- registration, clamp month ends, and honor shorter actual expiry.
  FOR eligible IN
    SELECT s.id,
      CASE WHEN cutoff AT TIME ZONE 'UTC' < (s.created_at AT TIME ZONE 'UTC')+interval '1 month' THEN 1
           WHEN cutoff AT TIME ZONE 'UTC' < (s.created_at AT TIME ZONE 'UTC')+interval '2 months' THEN 2
           ELSE 3 END AS window_no
    FROM public.shops s
    WHERE s.plan='trial' AND s.suspended_at IS NULL
      AND s.trial_ends_at>cutoff AND s.created_at<=cutoff
      AND cutoff AT TIME ZONE 'UTC' < (s.created_at AT TIME ZONE 'UTC')+interval '3 months'
    FOR SHARE OF s
  LOOP
    SELECT coalesce(sum(used),0)::int,
      coalesce(sum(used) FILTER(WHERE window_no=eligible.window_no),0)::int
    INTO total_before,current_before
    FROM private.style_assist_trial_image_usage WHERE shop_id=eligible.id;
    SELECT coalesce((SELECT used FROM private.style_assist_trial_usage
      WHERE shop_id=eligible.id AND kind='image'),0) INTO lifetime_before;
    carry_before:=greatest(0,lifetime_before-total_before);
    -- Attribute any debit made by an old container to the correct current
    -- historical window now, so it cannot spill into the next trial month.
    -- This does NOT increment the lifetime or actual provider usage.
    IF carry_before>0 THEN
      INSERT INTO private.style_assist_trial_image_usage AS old_usage(shop_id,window_no,used)
      VALUES(eligible.id,eligible.window_no,carry_before)
      ON CONFLICT(shop_id,window_no) DO UPDATE SET used=old_usage.used+excluded.used;
    END IF;
    INSERT INTO private.style_assist_trial_batch_reset_baseline
      (shop_id,epoch_id,window_no,used_before,lifetime_before,previous_unassigned)
    VALUES(eligible.id,1,eligible.window_no,current_before+carry_before,lifetime_before,carry_before);
  END LOOP;
END
$reset$;
COMMIT;
