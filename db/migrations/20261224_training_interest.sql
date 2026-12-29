begin;
create table if not exists private.training_interest (
 id uuid primary key default gen_random_uuid(),
 category text not null check(category in ('free','staff','dressmaker')),
 full_name text not null check(char_length(full_name) between 2 and 120),
 email text not null check(char_length(email) between 3 and 254),
 phone text not null default '' check(char_length(phone)<=30),
 location text not null default '' check(char_length(location)<=120),
 created_at timestamptz not null default now(),
 unique(category,email)
);
revoke all on private.training_interest from public;
commit;