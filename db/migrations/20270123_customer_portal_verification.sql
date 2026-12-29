begin;
create table private.customer_portal_verification (
  account_id uuid primary key references private.customer_portal_accounts(id) on delete cascade,
  token_digest text not null unique check (token_digest ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);
revoke all on private.customer_portal_verification from public, authenticated;
create function private.revoke_customer_portal_credentials() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if old.password_hash is distinct from new.password_hash or old.email is distinct from new.email or old.disabled_at is distinct from new.disabled_at or old.email_verified_at is distinct from new.email_verified_at then
    update private.customer_portal_sessions set revoked_at = now() where account_id = new.id and revoked_at is null;
  end if;
  if old.email is distinct from new.email then
    new.email_verified_at := null;
    delete from private.customer_portal_verification where account_id = new.id;
  end if;
  return new;
end;
$$;
create trigger customer_portal_credentials_changed before update on private.customer_portal_accounts for each row execute function private.revoke_customer_portal_credentials();
commit;
