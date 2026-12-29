begin;
-- Preserve every existing profile ID and all historical foreign keys.
alter table public.profiles add column auth_user_id uuid;
update public.profiles set auth_user_id=id;
alter table public.profiles alter column auth_user_id set not null;
alter table public.profiles add constraint profiles_auth_user_id_fkey foreign key(auth_user_id) references auth.users(id) on delete cascade;
alter table public.profiles add constraint profiles_auth_user_shop_key unique(auth_user_id,shop_id);
-- During compatibility rollout, legacy account creation continues to supply id.
create function private.set_legacy_profile_auth_identity() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
 if TG_OP='INSERT' then
   if NEW.auth_user_id is null then NEW.auth_user_id:=NEW.id; end if;
 elsif NEW.auth_user_id is distinct from OLD.auth_user_id then
   raise exception 'Profile account identity cannot be reassigned';
 end if;
 -- Fail closed until all tenant policies and account management routes migrate.
 if NEW.auth_user_id is distinct from NEW.id then
   raise exception 'Secondary studio profiles are not enabled yet';
 end if;
 return NEW;
end;
$$;
create trigger profile_auth_identity_guard before insert or update of auth_user_id,id on public.profiles
for each row execute function private.set_legacy_profile_auth_identity();
revoke all on function private.set_legacy_profile_auth_identity() from public;
commit;
