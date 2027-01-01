-- Un cierre conserva el importe confirmado sin alterar las marcaciones originales.
create table public.pay_period_settlements (
  user_id uuid not null references auth.users(id) on delete restrict,
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  paid_on date not null,
  amount_paid numeric(12, 2) not null check (amount_paid >= 0),
  primary key (user_id, period_start)
);

-- Las cuentas operativas pueden conservar su cargo sin generar remuneración.
create table public.payroll_exclusions (
  user_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.pay_period_settlements enable row level security;
alter table public.pay_period_settlements force row level security;
alter table public.payroll_exclusions enable row level security;
alter table public.payroll_exclusions force row level security;

revoke all on public.pay_period_settlements, public.payroll_exclusions from public, anon, authenticated;
grant select on public.pay_period_settlements, public.payroll_exclusions to authenticated;

create policy pay_period_settlements_read on public.pay_period_settlements
  for select to authenticated using (
    (select public.is_active_user())
    and (user_id = (select auth.uid()) or (select public.has_app_role(array['Administrador'])))
  );

create policy payroll_exclusions_read on public.payroll_exclusions
  for select to authenticated using (
    (select public.is_active_user())
    and (user_id = (select auth.uid()) or (select public.has_app_role(array['Administrador'])))
  );

insert into public.holidays (holiday_date, name, credited_hours, active)
values (date '2027-01-01', 'Año Nuevo', 8, true)
on conflict (holiday_date) do update
  set credited_hours = excluded.credited_hours, active = true;
