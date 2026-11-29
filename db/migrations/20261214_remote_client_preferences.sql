begin;
create table private.remote_client_preferences (
 customer_id uuid primary key references public.customers(id) on delete cascade,
 timezone text not null default 'UTC',
 service_mode text not null check(service_mode in ('local','remote','hybrid')),
 contact_channel text not null check(contact_channel in ('email','whatsapp','phone','none')),
 measurement_unit text not null check(measurement_unit in ('cm','in')),
 preferred_currency text not null check(preferred_currency ~ '^[A-Z]{3}$'),
 updated_at timestamptz not null default now()
);
revoke all on private.remote_client_preferences from public;
commit;
