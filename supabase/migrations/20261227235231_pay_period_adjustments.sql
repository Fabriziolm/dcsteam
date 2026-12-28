create table public.pay_period_adjustments (
  user_id uuid not null references auth.users(id) on delete restrict,
  period_start date not null,
  minutes integer not null check (minutes > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, period_start)
);

comment on table public.pay_period_adjustments is
  'Corrección de marcación acumulada por trabajador y período. No modifica las jornadas ni genera comidas.';

alter table public.pay_period_adjustments enable row level security;
alter table public.pay_period_adjustments force row level security;
revoke all on public.pay_period_adjustments from public, anon, authenticated;
grant select on public.pay_period_adjustments to authenticated;

create policy pay_period_adjustments_read
  on public.pay_period_adjustments for select to authenticated
  using (
    (select public.is_active_user())
    and (user_id = (select auth.uid()) or (select public.has_app_role(array['Administrador'])))
  );
