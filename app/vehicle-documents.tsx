"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type VehicleDocument = { id: string; name: string; plate: string; soat_expires_on: string | null; technical_review_expires_on: string | null };

function formatDate(date: string | null) {
  if (!date) return "Por registrar";
  return new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function VehicleDocuments({ admin = false }: { admin?: boolean }) {
  const [vehicles, setVehicles] = useState<VehicleDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    const { data, error: queryError } = await supabase.from("vehicles")
      .select("id,name,plate,soat_expires_on,technical_review_expires_on")
      .eq("active", true).order("name");
    if (queryError) setError("No se pudieron cargar los vencimientos de la flota.");
    else { setError(""); setVehicles((data || []) as VehicleDocument[]); }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel("vehicle-documents-live").on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () => void refresh()).subscribe();
    return () => { void client.removeChannel(channel); };
  }, [refresh]);

  async function save(vehicleId: string, field: "soat_expires_on" | "technical_review_expires_on", value: string) {
    if (!supabase) return;
    setSaving(vehicleId + field);
    setError("");
    const { error: updateError } = await supabase.from("vehicles").update({ [field]: value || null, updated_at: new Date().toISOString() }).eq("id", vehicleId);
    if (updateError) setError("No se pudo guardar la fecha. Verifica tus permisos y vuelve a intentar.");
    else await refresh();
    setSaving("");
  }

  return <section className="panel vehicle-documents" aria-labelledby="vehicle-documents-title">
    <header className="vehicle-documents-heading">
      <div><span>DOCUMENTOS DE LA FLOTA</span><h2 id="vehicle-documents-title">Vencimientos de vehículos</h2></div>
      <p>Fechas a la vista para todo el equipo.</p>
    </header>
    {error && <p className="module-error" role="alert">{error}</p>}
    {loading ? <p className="vehicle-documents-empty" role="status">Cargando vencimientos…</p> : vehicles.length === 0 ? <p className="vehicle-documents-empty">No hay unidades activas en la flota.</p> :
      <div className="vehicle-documents-list">{vehicles.map(vehicle => <article className="vehicle-document" key={vehicle.id}>
        <div className="vehicle-document-name"><span aria-hidden="true">↗</span><div><h3>{vehicle.name}</h3><p>{vehicle.plate}</p></div></div>
        {(["soat_expires_on", "technical_review_expires_on"] as const).map((field) => <div className="vehicle-document-date" key={field}>
          <span>{field === "soat_expires_on" ? "SOAT" : "Revisión técnica"}</span>
          {admin ? <label><span className="sr-only">Fecha de vencimiento de {field === "soat_expires_on" ? "SOAT" : "revisión técnica"} para {vehicle.name}</span><input type="date" value={vehicle[field] ?? ""} disabled={saving === vehicle.id + field} onChange={(event) => void save(vehicle.id, field, event.target.value)} /></label> : <strong className={!vehicle[field] ? "vehicle-date-missing" : ""}>{formatDate(vehicle[field])}</strong>}
        </div>)}</article>)}</div>}
    {admin && <p className="vehicle-documents-note">Administra las fechas desde este panel. «Por registrar» indica que falta ingresar la revisión técnica.</p>}
  </section>;
}
