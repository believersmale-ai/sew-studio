-- Opt a cookie session in when it enters Studio. Public visitors, alternate
-- identity types, and existing accounts are not migrated or signed out.
alter table private.sessions
  add column if not exists studio_activity_at timestamptz;
