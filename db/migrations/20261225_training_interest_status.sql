begin;
alter table private.training_interest add column if not exists status text not null default 'new' check(status in ('new','contacted','shortlisted','admitted','declined'));
alter table private.training_interest add column if not exists updated_at timestamptz not null default now();
commit;