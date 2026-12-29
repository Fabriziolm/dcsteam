begin;

create or replace function public.save_attendance_mark(
  mark_date date, shift_id uuid, evidence_path text,
  latitude double precision, longitude double precision, accuracy double precision,
  target_vehicle_id uuid default null, odometer numeric default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  saved_id uuid;
  marked_at timestamptz := now();
begin
  if actor is null or not public.is_active_user()
     or not public.has_app_role(array['Chofer','Auxiliar']) then
    raise exception 'Rol no autorizado';
  end if;
  if mark_date is null or evidence_path is null
     or split_part(evidence_path, '/', 1) <> actor::text
     or split_part(evidence_path, '/', 2) <> mark_date::text
     or latitude is null or not (latitude between -90 and 90)
     or longitude is null or not (longitude between -180 and 180)
     or accuracy is null or not (accuracy >= 0 and accuracy < 'Infinity'::double precision) then
    raise exception 'La fecha, ubicación y evidencia de la marcación deben ser válidas';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text, 0));
  select id into saved_id from public.time_entries
    where user_id = actor and work_date = mark_date
      and ((shift_id is null and clock_in_photo = evidence_path)
        or (id = shift_id and clock_out_photo = evidence_path))
    limit 1;
  if found then return saved_id; end if;

  if mark_date <> (marked_at at time zone 'America/Lima')::date then
    raise exception 'La fecha de la jornada cambió. Actualiza la aplicación';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'attendance-evidence' and name = evidence_path) then
    raise exception 'No se encontró la evidencia de la marcación';
  end if;

  if shift_id is null then
    if exists (select 1 from public.time_entries where user_id = actor and work_date = mark_date and clock_in is not null) then
      raise exception 'Ya existe una entrada para esta jornada. Actualiza la aplicación';
    end if;
    insert into public.time_entries (user_id, work_date, clock_in, clock_in_lat, clock_in_lng, clock_in_accuracy, clock_in_photo, status)
      values (actor, mark_date, marked_at, latitude, longitude, accuracy, evidence_path, 'Abierta')
      returning id into saved_id;
  else
    update public.time_entries
      set clock_out = marked_at, clock_out_lat = latitude, clock_out_lng = longitude,
          clock_out_accuracy = accuracy, clock_out_photo = evidence_path, status = 'Cerrada', updated_at = marked_at
      where id = shift_id and user_id = actor and work_date = mark_date
        and clock_in is not null and clock_out is null
      returning id into saved_id;
    if not found then raise exception 'La jornada ya no está abierta. Actualiza la aplicación'; end if;
  end if;

  if public.has_app_role(array['Chofer']) then
    if target_vehicle_id is null or odometer is null or odometer < 0 or odometer >= 'Infinity'::numeric then
      raise exception 'Selecciona una unidad e ingresa un kilometraje válido';
    end if;
    perform public.record_vehicle_odometer(target_vehicle_id, odometer);
  end if;
  return saved_id;
end;
$$;

create policy attendance_evidence_delete_unlinked on storage.objects
for delete to authenticated using (
  bucket_id = 'attendance-evidence'
  and (storage.foldername(name))[1] = auth.uid()::text
  and public.is_active_user()
  and not exists (
    select 1 from public.time_entries
    where user_id = auth.uid() and (clock_in_photo = objects.name or clock_out_photo = objects.name)
  )
);

create or replace function public.save_route_services(
  route_points jsonb, edited_service_id uuid, driver_id uuid, assistant_id uuid
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  point record;
  saved_id uuid;
  saved_count integer := 0;
begin
  if not public.is_active_user()
     or not public.has_app_role(array['Propietario','Administrador','Coordinador']) then
    raise exception 'Rol no autorizado';
  end if;
  if driver_id is not null and driver_id = assistant_id then
    raise exception 'El chofer y el auxiliar deben ser personas diferentes';
  end if;
  if route_points is null or jsonb_typeof(route_points) <> 'array' then
    raise exception 'Ingresa los puntos del servicio';
  end if;
  if jsonb_array_length(route_points) = 0 or
     (edited_service_id is not null and jsonb_array_length(route_points) <> 1) then
    raise exception 'Cantidad de puntos no válida';
  end if;

  for point in select * from jsonb_to_recordset(route_points) as input(
    service_date date, client_id uuid, vehicle_id uuid, merchandise text, origin text,
    destination text, destination_lat double precision, destination_lng double precision, scheduled_start time
  ) loop
    if point.client_id is null or nullif(trim(point.destination), '') is null then
      raise exception 'Selecciona un cliente e ingresa un destino';
    end if;
    if edited_service_id is null then
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(point.service_date::text || ':' || point.client_id::text, 1));
      if exists (
        select 1 from public.services s where s.service_date = point.service_date and s.client_id = point.client_id
        and s.status <> 'Cancelado' and lower(regexp_replace(trim(s.destination), '\s+', ' ', 'g'))
          = lower(regexp_replace(trim(point.destination), '\s+', ' ', 'g'))
      ) then continue; end if;
      insert into public.services (service_date, client_id, vehicle_id, merchandise, origin, destination,
        destination_lat, destination_lng, scheduled_start, delivery_points, status, created_by)
      values (point.service_date, point.client_id, point.vehicle_id, point.merchandise, point.origin, point.destination,
        point.destination_lat, point.destination_lng, point.scheduled_start, 1, 'Programado', auth.uid())
      returning id into saved_id;
    else
      update public.services set service_date = point.service_date, client_id = point.client_id,
        vehicle_id = point.vehicle_id, merchandise = point.merchandise, origin = point.origin,
        destination = point.destination, destination_lat = point.destination_lat,
        destination_lng = point.destination_lng, scheduled_start = point.scheduled_start, updated_at = now()
      where id = edited_service_id returning id into saved_id;
      if not found then raise exception 'No se encontró el servicio'; end if;
    end if;

    delete from public.service_assignments a where a.service_id = saved_id and
      ((a.assignment_role = 'Chofer' and a.user_id is distinct from driver_id)
        or (a.assignment_role = 'Auxiliar' and a.user_id is distinct from assistant_id));
    insert into public.service_assignments (service_id, user_id, assignment_role)
      select saved_id, member.user_id, member.role
      from (values (driver_id, 'Chofer'), (assistant_id, 'Auxiliar')) as member(user_id, role)
      where member.user_id is not null
      on conflict (service_id, user_id) do update
        set assignment_role = excluded.assignment_role, confirmed_at = null
        where service_assignments.assignment_role <> excluded.assignment_role;
    saved_count := saved_count + 1;
  end loop;
  return saved_count;
end;
$$;

revoke all on function public.save_attendance_mark(date, uuid, text, double precision, double precision, double precision, uuid, numeric) from public, anon;
grant execute on function public.save_attendance_mark(date, uuid, text, double precision, double precision, double precision, uuid, numeric) to authenticated;
revoke all on function public.save_route_services(jsonb, uuid, uuid, uuid) from public, anon;
grant execute on function public.save_route_services(jsonb, uuid, uuid, uuid) to authenticated;

insert into public.holidays (holiday_date, name)
values (date '2027-01-01', 'Año Nuevo')
on conflict (holiday_date) do nothing;

commit;
