"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { payDateLabel } from "../lib/worker-pay-period";

type OpenShift = { id: string; work_date: string; clock_in: string };

export function PendingAttendanceCorrections({ userId, today }: { userId: string; today: string }) {
  const [shifts, setShifts] = useState<OpenShift[]>([]);
  const [requested, setRequested] = useState<string[]>([]);
  const [editing, setEditing] = useState<OpenShift>();
  const [time, setTime] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void Promise.all([
      supabase.from("time_entries").select("id,work_date,clock_in").eq("user_id", userId)
        .lt("work_date", today).not("clock_in", "is", null).is("clock_out", null).order("work_date", { ascending: false }),
      supabase.from("attendance_correction_requests").select("time_entry_id")
        .eq("user_id", userId).eq("status", "Pendiente"),
    ]).then(([open, corrections]) => {
      if (cancelled) return;
      setError(open.error?.message || corrections.error?.message || "");
      setShifts(open.data || []);
      setRequested((corrections.data || []).map(item => item.time_entry_id));
    });
    return () => { cancelled = true; };
  }, [userId, today]);

  async function requestCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !editing || submitting.current) return;
    const proposed = new Date(`${time}:00-05:00`);
    if (!Number.isFinite(proposed.getTime()) || proposed.getTime() < Date.parse(editing.clock_in) || proposed.getTime() > Date.now()) {
      setError("La salida debe estar entre la entrada registrada y la hora actual.");
      return;
    }
    if (reason.trim().length < 8) { setError("Explica el motivo con al menos 8 caracteres."); return; }
    submitting.current = true;
    setSaving(true); setError("");
    try {
      const { error: requestError } = await supabase.from("attendance_correction_requests").insert({
        time_entry_id: editing.id, user_id: userId, correction_type: "Salida",
        proposed_time: proposed.toISOString(), reason: reason.trim(),
      });
      if (requestError && requestError.code !== "23505") { setError(requestError.message); return; }
      setRequested(current => [...current, editing.id]);
      setEditing(undefined);
    } catch {
      setError("No se pudo confirmar la solicitud. Revisa tu conexión.");
    } finally {
      setSaving(false);
      submitting.current = false;
    }
  }

  if (!shifts.length && !error) return null;
  return <section className="panel data-panel">
    <div className="panel-title"><h3>Jornadas anteriores sin salida</h3></div>
    {error && <p className="module-error" role="alert">{error}</p>}
    <ul>
      {shifts.map(shift => <li key={shift.id}>
        <strong>{payDateLabel(shift.work_date)}</strong>{" "}
        {requested.includes(shift.id) ? <span>Solicitud pendiente</span> :
          <button type="button" className="secondary" disabled={saving} onClick={() => {
            setEditing(shift); setTime(""); setReason(""); setError("");
          }}>Solicitar corrección</button>}
      </li>)}
    </ul>
    {editing && <form onSubmit={requestCorrection}>
      <h4>Salida del {payDateLabel(editing.work_date)}</h4>
      <div className="form-grid">
        <label>Fecha y hora de salida en Lima<input type="datetime-local" required value={time} onChange={event => setTime(event.target.value)} /></label>
        <label>Motivo<textarea required minLength={8} value={reason} onChange={event => setReason(event.target.value)} /></label>
      </div>
      <div className="form-actions">
        <button type="button" disabled={saving} onClick={() => { setEditing(undefined); setError(""); }}>Cancelar</button>
        <button className="primary" disabled={saving}>{saving ? "Enviando…" : "Enviar solicitud"}</button>
      </div>
    </form>}
  </section>;
}
