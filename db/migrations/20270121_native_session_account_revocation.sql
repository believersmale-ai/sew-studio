begin;
create or replace function private.revoke_native_on_credential_change()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  if TG_OP = 'DELETE' then
    update private.native_device_sessions set revoked_at = now() where user_id = OLD.user_id and revoked_at is null;
    return OLD;
  end if;
  if OLD.password_hash is distinct from NEW.password_hash or NEW.must_change_password is true then
    update private.native_device_sessions set revoked_at = now() where user_id = OLD.user_id and revoked_at is null;
  end if;
  return NEW;
end;
$$;
revoke all on function private.revoke_native_on_credential_change() from public;
drop trigger if exists native_credential_revocation on private.credentials;
create trigger native_credential_revocation after update or delete on private.credentials
for each row execute function private.revoke_native_on_credential_change();
commit;
