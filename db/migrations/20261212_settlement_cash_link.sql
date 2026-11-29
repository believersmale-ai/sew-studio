begin;
alter table private.studio_resource_movements add column cash_expense_id uuid unique references private.studio_cash_expenses(id) on delete restrict;
commit;
