-- Readable reference IDs are support identifiers, never credentials or tenant selectors.
-- Keep the authoritative shop/auth UUIDs and all foreign keys unchanged. Registries
-- are private so existing SELECT * responses cannot accidentally expose the references.
begin;

create table private.studio_reference_ids (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  reference_no bigint generated always as identity (no cycle) unique not null check (reference_no > 0)
);
create table private.user_reference_ids (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reference_no bigint generated always as identity (no cycle) unique not null check (reference_no > 0)
);
alter table private.studio_reference_ids enable row level security;
alter table private.user_reference_ids enable row level security;
revoke all on private.studio_reference_ids,private.user_reference_ids from public,anon,authenticated,service_role;
revoke all on sequence private.studio_reference_ids_reference_no_seq,private.user_reference_ids_reference_no_seq from public,anon,authenticated,service_role;

-- Serialize against concurrent account/studio inserts throughout the backfill.
-- Assign existing records chronologically with immutable UUID tie-breaks.
lock table auth.users,public.shops in share row exclusive mode;
insert into private.studio_reference_ids(shop_id)
  select id from public.shops order by created_at,id;
insert into private.user_reference_ids(user_id)
  select id from auth.users order by created_at,id;

create function private.allocate_studio_reference() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  insert into private.studio_reference_ids(shop_id) values(new.id);
  return new;
end
$$;
create function private.allocate_user_reference() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
  insert into private.user_reference_ids(user_id) values(new.id);
  return new;
end
$$;
create function private.prevent_reference_reassignment() returns trigger
language plpgsql set search_path=pg_catalog as $$
begin
  raise exception 'Reference IDs are immutable';
end
$$;
create trigger allocate_studio_reference after insert on public.shops
  for each row execute function private.allocate_studio_reference();
create trigger allocate_user_reference after insert on auth.users
  for each row execute function private.allocate_user_reference();
create trigger protect_studio_reference before update on private.studio_reference_ids
  for each row execute function private.prevent_reference_reassignment();
create trigger protect_user_reference before update on private.user_reference_ids
  for each row execute function private.prevent_reference_reassignment();
revoke all on function private.allocate_studio_reference(),private.allocate_user_reference(),private.prevent_reference_reassignment() from public,anon,authenticated,service_role;
comment on table private.user_reference_ids is 'Platform sign-in account reference (auth.users); one account may have multiple memberships. Not a login identifier. Deletion cascades for privacy; its sequence number is never reused.';
comment on table private.studio_reference_ids is 'Studio support/business reference. Not a tenant selector. Deletion cascades for privacy; its sequence number is never reused.';
commit;
