begin;
-- Native only. Existing credentials do not gain time on migration.
alter table private.native_device_sessions add column if not exists last_user_activity_at timestamptz;
update private.native_device_sessions set last_user_activity_at=created_at where last_user_activity_at is null;
alter table private.native_device_sessions alter column last_user_activity_at set default now();
alter table private.native_device_sessions alter column last_user_activity_at set not null;
commit;
