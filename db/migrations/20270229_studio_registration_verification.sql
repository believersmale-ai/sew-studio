-- Only new studio sign-ups explicitly staged for verification get this flag.
-- Do not infer that legacy users proved mailbox ownership.
alter table auth.users add column if not exists studio_activation_pending boolean not null default false;
create table if not exists private.studio_registration_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_hash text not null check (email_hash ~ '^[a-f0-9]{64}$'),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  last_sent_at timestamptz not null default now(),
  send_window_started timestamptz not null default now(),
  send_count integer not null default 1 check (send_count between 1 and 4),
  used_at timestamptz
);
revoke all on private.studio_registration_tokens from public;
-- All session writers (including older/native paths) fail closed until the
-- mailbox owner actively redeems the single-use confirmation.
create or replace function private.require_studio_activation() returns trigger language plpgsql as $$
begin
 if exists (select 1 from auth.users where id=new.user_id and studio_activation_pending) then
   raise exception 'Studio email confirmation required' using errcode='42501';
 end if;
 return new;
end $$;
drop trigger if exists require_studio_activation on private.sessions;
create trigger require_studio_activation before insert on private.sessions for each row execute function private.require_studio_activation();
drop trigger if exists require_studio_activation on private.native_device_sessions;
create trigger require_studio_activation before insert on private.native_device_sessions for each row execute function private.require_studio_activation();
