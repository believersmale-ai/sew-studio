-- Match the new signup default for direct inserts. No existing trial is changed.
ALTER TABLE public.shops
  ALTER COLUMN trial_ends_at SET DEFAULT (
    ((now() AT TIME ZONE 'UTC') + interval '3 months') AT TIME ZONE 'UTC'
  );
