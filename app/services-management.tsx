"use client";

import { useAlertRecordFocus } from "./alert-record";

import { CalendarCheck, Car, CheckCircle, MapPin, PencilSimple, Plus, SpinnerGap, Users, WarningCircle } from "@phosphor-icons/react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

type Option = { id: string; name: string };
type Staff = { id: string; full_name: string | null; email: string | null };
type ServiceRow = {
  id: string; client_id: string | null; vehicle_id: string | null; service_date: string; created_at?: string; merchandise: string | null; origin: string | null; destination: string | null;
  scheduled_start: string | null; destination_lat?: number | null; destination_lng?: number | null; assignments?: Array<{ user_id: string; assignment_role: string }>; status: string; clients: { name: string } | null; vehicles: { name: string; plate: string } | null;
};

const splitClientOptions=(items:Option[])=>{
  const exact=new Map(items.map(item=>[item.name.trim().toLocaleLowerCase("es-PE"),item]));
  const result=new Map<string,Option>();
  for(const item of items){
    const parts=item.name.split(/\s+(?:\+|\/|\-|y)\s+|\s*,\s*/i).map(value=>value.trim()).filter(Boolean);
    for(const part of parts){const match=exact.get(part.toLocaleLowerCase("es-PE"));if(match)result.set(match.id,match)}
  }
  return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));
};

const statuses = ["Programado", "Editar datos", "En ruta", "Completado", "Cancelado"];

export function ServicesManagement({ alertId }: { alertId?: string } = {}) {
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [clients, setClients] = useState<Option[]>([]);
  const [vehicles, setVehicles] = useState<Array<Option & { plate: string }>>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  useAlertRecordFocus(alertId, loading);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const draftRestored = useRef(false);
  const savingService = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [filterClient, setFilterClient] = useState("");
  const [form, setForm] = useState({ service_date: new Date().toISOString().slice(0, 10), client_id: "", vehicle_id: "", merchandise: "", origin: "", destination: "", destination_lat: "", destination_lng: "", delivery_points: "1", scheduled_start: "", driver_id: "", assistant_id: "" });
  useEffect(() => {
    try {
      const draft = localStorage.getItem("dcs_service_form_draft");
      if (draft) {
        const saved = JSON.parse(draft) as { form?: Partial<typeof form>; editingId?: string | null; showForm?: boolean; hasLoadedAssignments?: boolean } & Partial<typeof form>;
        if (!saved.editingId || saved.hasLoadedAssignments) {
          setForm(current => ({ ...current, ...(saved.form || saved) }));
          if (saved.editingId) setEditingId(saved.editingId);
          if (saved.showForm || saved.editingId) setShowForm(true);
        }
      }
    } catch { /* borrador inválido: continuar con formulario vacío */ }
    window.setTimeout(() => { draftRestored.current = true; }, 0);
  }, []);
  useEffect(() => {
    if (draftRestored.current) localStorage.setItem("dcs_service_form_draft", JSON.stringify({ form, editingId, showForm, hasLoadedAssignments: Boolean(editingId) }));
  }, [form, editingId, showForm]);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError("");
    const [serviceResult, clientResult, vehicleResult, staffResult, targetResult] = await Promise.all([
      supabase.from("services").select("id,client_id,vehicle_id,service_date,created_at,merchandise,origin,destination,destination_lat,destination_lng,scheduled_start,status,clients(name),vehicles(name,plate),assignments:service_assignments(user_id,assignment_role)").order("service_date", { ascending: false }).order("created_at", { ascending: false }).limit(500),
      supabase.from("clients").select("id,name").eq("active", true).order("name"),
      supabase.from("vehicles").select("id,name,plate").eq("active", true).order("name"),
      supabase.from("profiles").select("id,full_name,email").eq("active", true).order("full_name"),
      alertId ? supabase.from("services").select("id,client_id,vehicle_id,service_date,created_at,merchandise,origin,destination,destination_lat,destination_lng,scheduled_start,status,clients(name),vehicles(name,plate),assignments:service_assignments(user_id,assignment_role)").eq("id", alertId).maybeSingle() : null,
    ]);
    const firstError = serviceResult.error || clientResult.error || vehicleResult.error || staffResult.error || targetResult?.error;
    if (firstError) setError(`No se pudieron cargar las operaciones: ${firstError.message}`);
    else {
      setServices(([...(serviceResult.data ?? []), ...(targetResult?.data && !serviceResult.data?.some(row => row.id === alertId) ? [targetResult.data] : [])] as unknown as ServiceRow[]).sort((a,b)=>{const todayMs=new Date(`${new Date().toISOString().slice(0,10)}T00:00:00`).getTime(),aMs=new Date(`${a.service_date}T00:00:00`).getTime(),bMs=new Date(`${b.service_date}T00:00:00`).getTime(),aFuture=aMs>=todayMs,bFuture=bMs>=todayMs;return aFuture!==bFuture?(aFuture?-1:1):(aFuture?aMs-bMs:bMs-aMs)}));
      setClients(splitClientOptions((clientResult.data ?? []) as Option[]));
      setVehicles((vehicleResult.data ?? []) as Array<Option & { plate: string }>);
      setStaff((staffResult.data ?? []) as Staff[]);
    }
    setLoading(false);
  }, [alertId]);

  useEffect(() => {
    void loadData();
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel("services-live").on("postgres_changes", { event: "*", schema: "public", table: "services" }, () => void loadData()).subscribe();
    return () => { void client.removeChannel(channel); };
  }, [loadData]);

  async function createService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || savingService.current) return;
    if (form.driver_id && form.driver_id === form.assistant_id) {
      setError("El chofer y el auxiliar deben ser personas diferentes.");
      return;
    }
    const points = form.destination.split(/\r?\n/).map(line => {
      const [destination, lat, lng] = line.split("|").map(part => part.trim());
      return { destination, lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null };
    }).filter(point => point.destination);
    if (!points.length || !form.client_id) { setError("Selecciona un cliente e ingresa al menos un destino."); return; }
    const selectedPoints = editingId ? points.slice(0, 1) : points;
    const routePoints = selectedPoints.map(point => ({
      service_date: form.service_date, client_id: form.client_id, vehicle_id: form.vehicle_id || null,
      merchandise: form.merchandise || null, origin: form.origin || null, destination: point.destination,
      destination_lat: Number.isFinite(point.lat) ? point.lat : null,
      destination_lng: Number.isFinite(point.lng) ? point.lng : null, scheduled_start: form.scheduled_start || null,
    }));
    savingService.current = true;
    setSaving(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.rpc("save_route_services", {
        route_points: routePoints, edited_service_id: editingId,
        driver_id: form.driver_id || null, assistant_id: form.assistant_id || null,
      });
      if (error) { setError(error.message); return; }
      if (!data) { setError("Todos esos puntos ya están registrados para ese cliente y fecha."); return; }
      setShowForm(false); setEditingId(null);
      setMessage(editingId ? "Servicio y asignaciones actualizados." : "Servicios creados: " + data + ". Repetidos omitidos: " + (points.length - data) + ".");
      localStorage.removeItem("dcs_service_form_draft");
      setForm(current => ({ ...current, merchandise: "", origin: "", destination: "", scheduled_start: "", driver_id: "", assistant_id: "" }));
      await loadData();
    } catch {
      setError("No se pudo confirmar el guardado. Revisa tu conexión y el estado del servicio.");
    } finally {
      savingService.current = false;
      setSaving(false);
    }
  }

  function editService(service: ServiceRow) {
    setEditingId(service.id); setShowForm(true); setError(""); setMessage("");
    const destination = service.destination_lat == null && service.destination_lng == null
      ? service.destination || ""
      : [service.destination, service.destination_lat, service.destination_lng].join(" | ");
    setForm(current => ({ ...current, service_date: service.service_date, client_id: service.client_id || "",
      vehicle_id: service.vehicle_id || "", merchandise: service.merchandise || "", origin: service.origin || "",
      destination, scheduled_start: service.scheduled_start || "",
      driver_id: service.assignments?.find(row => row.assignment_role === "Chofer")?.user_id || "",
      assistant_id: service.assignments?.find(row => row.assignment_role === "Auxiliar")?.user_id || "",
    }));
  }

  async function updateStatus(id: string, status: string) {
    if (!supabase) return;
    const current = services.find((service) => service.id === id);
    if (!current || current.status === status) return;
    if (status === "Editar datos") { editService(current); return; }
    if (status === "Completado" && !window.confirm("¿Confirmas el cierre de este servicio? Se enviará una alerta de facturación al administrador.")) return;
    if (status === "Cancelado" && !window.confirm("¿Confirmas la cancelación de este servicio?")) return;
    setUpdatingId(id); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("services").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (updateError) setError(`No se pudo actualizar el servicio: ${updateError.message}`);
    else {
      setMessage(status === "Completado" ? "Servicio cerrado. Se generó la alerta de facturación." : `Servicio actualizado a ${status}.`);
      await loadData();
    }
    setUpdatingId("");
  }

  const visibleServices = services.filter((service) => (!filterMonth || service.service_date.startsWith(filterMonth)) && (!filterClient || service.client_id === filterClient));
  const routeGroups = useMemo(() => {
    const groups = new Map<string, ServiceRow[]>();
    visibleServices.forEach(service => {
      const key = [service.service_date, service.client_id, service.origin || "", service.vehicles?.plate || "", service.scheduled_start || ""].join("|");
      groups.set(key, [...(groups.get(key) || []), service]);
    });
    return [...groups.entries()].map(([key, points]) => ({ key, points }));
  }, [visibleServices]);
  const editedService = services.find(service => service.id === editingId);
  const destinationLines = form.destination.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const destinationNames = destinationLines.map((line) => line.split("|")[0].trim().toLocaleLowerCase("es-PE").replace(/\s+/g, " "));
  const uniqueDestinationCount = new Set(destinationNames).size;
  const repeatedDestinationCount = Math.max(0, destinationLines.length - uniqueDestinationCount);
  const coordinateCount = destinationLines.filter((line) => { const parts = line.split("|").map((part) => part.trim()); return parts.length >= 3 && Number.isFinite(Number(parts[1])) && Number.isFinite(Number(parts[2])); }).length;

  return (
    <>
    <main className="content">
      <section className="welcome"><div><span className="live-dot">OPERACIÓN EN TIEMPO REAL</span><h2>Servicios y asignaciones</h2><p>Programa rutas, asigna personal y controla el avance de cada servicio.</p></div><button className="primary" onClick={() => setShowForm(!showForm)}><Plus size={19} />{showForm ? "Cerrar formulario" : "Nuevo servicio"}</button></section>
      {error && <div className="module-error"><WarningCircle size={20} />{error}</div>}
      {message && <div className="module-success"><CheckCircle size={20} />{message}</div>}
      {showForm && <form className="service-form panel" onSubmit={createService}><div className="panel-title"><div><span>NUEVA OPERACIÓN</span><h3>{editingId ? "Editar servicio" : "Programar servicio"}</h3></div></div><div className="form-grid"><label>Fecha<input type="date" value={form.service_date} onChange={(e) => setForm({ ...form, service_date: e.target.value })} required /></label><label>Cliente<select value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })} required><option value="">Seleccionar</option>{editedService?.client_id && !clients.some(client => client.id === editedService.client_id) && <option value={editedService.client_id}>{editedService.clients?.name || "Cliente actual"}</option>}{clients.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Unidad<select value={form.vehicle_id} onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}><option value="">Sin asignar</option>{editedService?.vehicle_id && !vehicles.some(vehicle => vehicle.id === editedService.vehicle_id) && <option value={editedService.vehicle_id}>{editedService.vehicles?.plate || "Unidad actual"}</option>}{vehicles.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.plate}</option>)}</select></label><label>Hora<input type="time" value={form.scheduled_start} onChange={(e) => setForm({ ...form, scheduled_start: e.target.value })} /></label><label>Chofer<select value={form.driver_id} onChange={(e) => setForm({ ...form, driver_id: e.target.value })}><option value="">Sin asignar</option>{staff.map((item) => <option value={item.id} key={item.id}>{item.full_name || item.email}</option>)}</select></label><label>Auxiliar<select value={form.assistant_id} onChange={(e) => setForm({ ...form, assistant_id: e.target.value })}><option value="">Sin asignar</option>{form.assistant_id && !staff.some(person => person.id === form.assistant_id) && <option value={form.assistant_id}>Auxiliar actualmente asignado</option>}{staff.map((item) => <option value={item.id} key={item.id}>{item.full_name || item.email}</option>)}</select></label><label className="wide">Mercadería<input value={form.merchandise} onChange={(e) => setForm({ ...form, merchandise: e.target.value })} placeholder="Descripción de la carga" /></label><label>Origen<input value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} placeholder="Punto de recojo" /></label><label className="wide">Establecimientos / puntos<textarea value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="Pega aquí la lista: un establecimiento por línea" rows={7} required /><button type="button" className="add-destination" onClick={() => setForm((current) => ({ ...current, destination: current.destination ? `${current.destination}\n` : "" }))}><Plus size={15} /> Agregar otra línea</button></label><div className="destination-preview wide"><strong>Validación antes de guardar</strong><span>{uniqueDestinationCount} punto{uniqueDestinationCount === 1 ? "" : "s"} únicos · {coordinateCount} con coordenadas · {repeatedDestinationCount} repetidos omitibles</span>{repeatedDestinationCount > 0 && <small>Revisa las líneas repetidas; la app guardará solo una por establecimiento y fecha.</small>}</div><p className="form-help wide">Las coordenadas son opcionales. Si las tienes, escríbelas en la misma línea: Establecimiento | latitud | longitud. Sin coordenadas, el chofer verá el nombre/dirección y el administrador verá el estado de validación.</p></div><div className="form-actions"><button type="button" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancelar</button><button className="primary" disabled={saving}>{saving ? "Guardando…" : editingId ? "Guardar cambios" : "Crear servicios"}</button></div></form>}
      <section className="panel operations-list"><div className="panel-title"><div><span>AGENDA OPERATIVA</span><h3>Rutas asignadas</h3></div><button disabled={loading} onClick={() => void loadData()}>{loading ? "Actualizando…" : "Actualizar"}</button></div><div className="table-filters"><label>Mes<input type="month" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} /></label><label>Cliente<select value={filterClient} onChange={(e) => setFilterClient(e.target.value)}><option value="">Todos los clientes</option>{clients.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>{(filterMonth || filterClient) && <button type="button" onClick={() => { setFilterMonth(""); setFilterClient(""); }}>Limpiar filtros</button>}</div>{loading ? <div className="empty-state"><SpinnerGap className="spin" size={28} /> Cargando servicios…</div> : routeGroups.length === 0 ? <div className="empty-state"><CalendarCheck size={32} /> No hay rutas para los filtros seleccionados.</div> : routeGroups.map(({key,points}) => {const first=points[0],completedPoints=points.filter(point=>point.status==="Completado").length;return <details className="operation-route" key={key}><summary><div className="operation-date"><strong>{new Date(`${first.service_date}T12:00:00`).toLocaleDateString("es-PE", { day: "2-digit", month: "short" })}</strong><span>{first.scheduled_start?.slice(0,5) || "—"}</span></div><div className="operation-main"><strong>{first.clients?.name ?? "Cliente sin asignar"}</strong><span><MapPin size={14}/>{first.origin || "Origen pendiente"} · {points.length} punto{points.length===1?"":"s"}</span><span><Car size={14}/>{first.vehicles ? `${first.vehicles.name} · ${first.vehicles.plate}` : "Unidad pendiente"}</span></div><b className={`route-progress ${completedPoints===points.length?"complete":""}`}>{completedPoints} de {points.length}</b></summary><div className="route-point-list">{points.map((point,index)=><article className={"route-point" + (point.id === alertId ? " alert-record-highlight" : "")} key={point.id} id={"alert-record-" + point.id} tabIndex={point.id === alertId ? -1 : undefined}><b>{index+1}</b><div><strong>{point.destination || "Destino pendiente"}</strong><small>{point.merchandise || "Sin detalle de mercadería"}</small></div><button type="button" onClick={()=>editService(point)} aria-label={`Editar ${point.destination||"punto"}`}><PencilSimple size={15}/></button><select className={`status-select ${point.status === "Completado" ? "status-completed" : point.status === "Programado" ? "status-programmed" : ""}`} disabled={updatingId === point.id} value={point.status} onChange={(e) => void updateStatus(point.id, e.target.value)}>{statuses.map(status=><option key={status}>{status}</option>)}</select></article>)}</div></details>})}</section>
    </main>
    </>
  );
}
