begin;
-- An authenticated studio member owns a distinct learner identity keyed by the
-- immutable auth user ID, not by an email that may have been entered by an owner.
-- Existing email-code learners and all of their learning records remain intact.
alter table public.academy_learners
  add column if not exists auth_kind text not null default 'email',
  add column if not exists studio_user_id uuid references auth.users(id) on delete set null;

alter table public.academy_learners drop constraint if exists academy_learners_auth_kind_check;
alter table public.academy_learners
  add constraint academy_learners_auth_kind_check
  check (auth_kind in ('email', 'studio') and (auth_kind = 'studio' or studio_user_id is null));

-- An account deletion leaves historical studio learning records intact and
-- permanently ineligible for the public email-code sign-in flow.
create unique index if not exists academy_learners_studio_user_key
  on public.academy_learners (studio_user_id);
drop index if exists public.academy_learners_email_key;
create unique index academy_learners_email_key
  on public.academy_learners (lower(email)) where auth_kind = 'email';
commit;
