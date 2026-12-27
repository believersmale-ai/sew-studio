-- The approved pilot allowance is twelve sketch attempts per trial month.
-- Upgrade only the former maximum saved as a non-secret setting. Preserve
-- explicit lower/disabled limits, all usage ledgers and all paid/shared limits.
UPDATE public.system_integration_settings
SET value = '12', updated_at = now()
WHERE key = 'style_trial_image_limit' AND NOT is_secret AND btrim(value) = '4';
