begin;
-- Existing manual roster entries remain staff. These are studio-local
-- labels and scoped assigned-work links, never primary profile roles.
alter table private.manual_staff_roster
  add column role text not null default 'staff'
  check (role in ('staff','trainer'));
commit;
