create table if not exists private.academy_access_requests (
 id bigint generated always as identity primary key,
 shop_id text not null,
 requested_by text not null,
 status text not null default 'pending' check(status in ('pending','approved','declined')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by text
);
create unique index if not exists academy_one_pending on private.academy_access_requests(shop_id) where status='pending';
revoke all on private.academy_access_requests from public;
