alter table public.vehicles
  add column soat_expires_on date,
  add column technical_review_expires_on date;

update public.vehicles
set soat_expires_on = date '2027-02-14'
where upper(regexp_replace(plate, '[^A-Z0-9]', '', 'g')) = 'BYG761';

update public.vehicles
set soat_expires_on = date '2027-09-18'
where upper(regexp_replace(plate, '[^A-Z0-9]', '', 'g')) = 'AWX880';

comment on column public.vehicles.soat_expires_on is 'Fecha de vencimiento del SOAT. Visible para usuarios activos de la aplicación.';
comment on column public.vehicles.technical_review_expires_on is 'Fecha de vencimiento de la revisión técnica. Visible para usuarios activos de la aplicación.';
