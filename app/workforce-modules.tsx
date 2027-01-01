"use client";

import { refreshAlertRecords, useAlertRecordFocus } from "./alert-record";
import type { AttendanceSelection } from "./attendance-management";
import { PendingAttendanceCorrections } from "./pending-attendance-corrections";

import {
  ArrowsClockwise,
  CheckCircle,
  Camera,
  Clock,
  MapPin,
  Plus,
  SpinnerGap,
  UserCircle,
  Users,
  WarningCircle,
} from "@phosphor-icons/react";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatPayMinutes, payDateLabel, summarizeWorkerPay, type PayAdjustment } from "../lib/worker-pay-period";
import { usePayCalendar } from "./use-pay-calendar";
import { useReportingYear, yearRange } from "./reporting-year";

type Finding = {
  id: string;
  category: string;
  severity: string;
  description: string;
  status: string;
  created_at: string;
  vehicles: { name: string; plate: string } | null;
};
type Entry = {
  id: string;
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  break_minutes: number;
  status: string;
  notes: string | null;
};
type Holiday = { holiday_date:string; name:string; credited_hours:number };
type ImportedWorkHour = { id:string; user_id:string|null; worker_label:string; week_start:string; worked_minutes:number; source_value:string|null }; type AdminAttendance = { user_id:string; work_date:string; clock_in:string|null; clock_out:string|null; break_minutes:number; status:string };
type AdminStaff = { id:string; email:string|null; full_name:string|null; active:boolean; role:string };
type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
};
const DRIVER_HOURLY_RATE = 10.41;
const AUXILIARY_PREVIOUS_HOURLY_RATE = 6.77;
const AUXILIARY_HOURLY_RATE = 1500 / 24 / 8;
const AUXILIARY_RATE_EFFECTIVE_MONTH = "2026-10";
const currentMonth = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
};
const hourlyRateForRole = (role:string, month = currentMonth()) => role === "Chofer" ? DRIVER_HOURLY_RATE : month >= AUXILIARY_RATE_EFFECTIVE_MONTH ? AUXILIARY_HOURLY_RATE : AUXILIARY_PREVIOUS_HOURLY_RATE;
const formatHourlyRate = (rate:number) => rate.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
export function FindingsManagement({
  canManage = false,
  alertId,
}: {
  canManage?: boolean;
  alertId?: string;
}) {
  const {year}=useReportingYear(),range=yearRange(year);
  const [rows, setRows] = useState<Finding[]>([]),
    [loading, setLoading] = useState(true),
    [show, setShow] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [form, setForm] = useState({
    category: "Operación",
    severity: "Media",
    description: "",
  });
  useAlertRecordFocus(alertId, loading);
  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    let query = supabase
      .from("findings")
      .select(
        "id,category,severity,description,status,created_at,vehicles(name,plate)",
      )
      .order("created_at", { ascending: false });
    query = alertId ? query.eq("id", alertId) : query.gte("created_at", range.start + "T00:00:00").lte("created_at", range.end + "T23:59:59").limit(100);
    const r = await query;
    if (r.error) setError(r.error.message);
    else setRows((r.data || []) as unknown as Finding[]);
    setLoading(false);
  }, [range.start,range.end,alertId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    const { data } = await supabase.auth.getUser();
    const r = await supabase
      .from("findings")
      .insert({ ...form, reported_by: data.user?.id, status: "Abierto" });
    if (r.error) setError(r.error.message);
    else {
      setMessage("Incidencia registrada.");
      setShow(false);
      setForm({ ...form, description: "" });
      await load();
    }
    setSaving(false);
  }
  async function resolve(id: string, status: string) {
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    const r = await supabase
      .from("findings")
      .update({
        status,
        resolved_by: status === "Resuelto" ? data.user?.id : null,
        resolved_at: status === "Resuelto" ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("status")
      .maybeSingle();
    if (r.error || r.data?.status !== status) setError(r.error?.message || "No se confirmó el nuevo estado de la incidencia.");
    else {
      setError("");
      refreshAlertRecords();
      await load();
    }
  }
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">SEGURIDAD Y CONTROL</span>
          <h2>Incidencias</h2>
          <p>Registra y da seguimiento a hallazgos de la operación.</p>
        </div>
        <button className="primary" onClick={() => setShow(!show)}>
          <Plus size={19} />
          Nueva incidencia
        </button>
      </section>
      {error && (
        <div className="module-error">
          <WarningCircle size={20} />
          {error}
        </div>
      )}
      {message && (
        <div className="module-success">
          <CheckCircle size={20} />
          {message}
        </div>
      )}
      {show && (
        <form className="service-form panel" onSubmit={save}>
          <div className="form-grid">
            <label>
              Categoría
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {[
                  "Operación",
                  "Vehículo",
                  "Seguridad",
                  "Documentación",
                  "Cliente",
                  "Otro",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Severidad
              <select
                value={form.severity}
                onChange={(e) => setForm({ ...form, severity: e.target.value })}
              >
                <option>Baja</option>
                <option>Media</option>
                <option>Alta</option>
                <option>Crítica</option>
              </select>
            </label>
            <label className="wide">
              Descripción
              <input
                required
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </label>
          </div>
          <div className="form-actions">
            <button type="button" onClick={() => setShow(false)}>
              Cancelar
            </button>
            <button className="primary" disabled={saving}>
              Registrar
            </button>
          </div>
        </form>
      )}
      <section className="panel data-panel">
        {loading ? (
          <div className="empty-state">
            <SpinnerGap className="spin" size={28} />
          </div>
        ) : rows.length === 0 ? (
          <div className={canManage ? "empty-state" : "worker-empty"}>
            <CheckCircle size={18} />
            No hay incidencias registradas.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Categoría</th>
                  <th>Severidad</th>
                  <th>Descripción</th>
                  <th>Unidad</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} id={"alert-record-" + r.id} tabIndex={alertId === r.id ? -1 : undefined} className={alertId === r.id ? "alert-record-highlight" : undefined}>
                    <td>
                      {new Date(r.created_at).toLocaleDateString("es-PE")}
                    </td>
                    <td>{r.category}</td>
                    <td>{r.severity}</td>
                    <td className="wrap-cell">{r.description}</td>
                    <td>
                      {r.vehicles
                        ? `${r.vehicles.name} · ${r.vehicles.plate}`
                        : "—"}
                    </td>
                    <td>
                      {canManage ? (
                        <select
                          className="status-select"
                          value={r.status}
                          onChange={(e) => void resolve(r.id, e.target.value)}
                        >
                          <option>Abierto</option>
                          <option>En revisión</option>
                          <option>Resuelto</option>
                          <option>Descartado</option>
                        </select>
                      ) : (
                        <b className="table-status">{r.status}</b>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

export function HoursManagement({role,userId}:{role:"Chofer"|"Auxiliar";userId:string}) {
  const calendar = usePayCalendar(userId);
  const { today, period: workerPayPeriod } = calendar;
  const periodStart = workerPayPeriod.start;
  const settlement = calendar.paid.get(userId);
  const through = settlement?.period_end ?? today;
  const excluded = calendar.excluded.has(userId);
  const workerPayWeeks = workerPayPeriod.weeks;
  const [adjustmentMinutes, setAdjustmentMinutes] = useState(0);
  const [workerName, setWorkerName] = useState("");
  const [payRows,setPayRows]=useState<Entry[]>([]),
    [holidays,setHolidays]=useState<Holiday[]>([]),
    [importedHours,setImportedHours]=useState<ImportedWorkHour[]>([]),
    [selectedWeeks,setSelectedWeeks]=useState<string[]>([]),
    [loading, setLoading] = useState(true),
    [historyError, setHistoryError] = useState(""),
    [payError, setError] = useState("");
  const error = calendar.error || payError;
  useEffect(() => {
    if (!supabase || calendar.loading) return;
    let cancelled = false;
    setLoading(true);
    setSelectedWeeks(workerPayPeriod.weeks.map(week => week.start));
    void Promise.all([
      supabase.from("time_entries").select("id,work_date,clock_in,clock_out,break_minutes,status,notes").eq("user_id",userId).gte("work_date",workerPayPeriod.start).lte("work_date",workerPayPeriod.end).order("work_date", { ascending: false }),
      supabase.from("holidays").select("holiday_date,name,credited_hours").eq("active",true).gte("holiday_date",workerPayPeriod.start).lte("holiday_date",workerPayPeriod.end),
      supabase.from("imported_work_hours").select("id,user_id,worker_label,week_start,worked_minutes,source_value").eq("user_id",userId).order("week_start",{ascending:false}),
      supabase.from("pay_period_adjustments").select("minutes").eq("user_id", userId).eq("period_start", periodStart).maybeSingle(),
      supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    ]).then(([pay,h,imported,adjustment,profile]) => {
      if (cancelled) return;
      setError(pay.error?.message || h.error?.message || adjustment.error?.message || "");
      setAdjustmentMinutes(adjustment.data?.minutes ?? 0);
      setWorkerName(profile.data?.full_name || "");
      setHistoryError(imported.error?.message || "");
      setPayRows((pay.data || []) as Entry[]);
      setHolidays((h.data || []) as Holiday[]);
      setImportedHours((imported.data || []) as ImportedWorkHour[]);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [userId, workerPayPeriod, periodStart, calendar.loading]);

  const weekly = useMemo(
    () => summarizeWorkerPay(payRows, holidays, role, workerPayWeeks.filter(week => selectedWeeks.includes(week.start)), through, adjustmentMinutes),
    [payRows, holidays, role, selectedWeeks, through, workerPayWeeks, adjustmentMinutes],
  );
  const toggleWeek = (start: string) => setSelectedWeeks(current =>
    current.includes(start) ? current.filter(value => value !== start) : [...current, start],
  );
  const selectedRanges = workerPayWeeks.filter(week => selectedWeeks.includes(week.start));
  const dailyPay = [...new Set([
    ...payRows.map(row => row.work_date),
    ...holidays.map(row => row.holiday_date),
  ])].sort().flatMap(date => {
    if (date > through || !selectedRanges.some(week => date >= week.start && date <= week.end)) return [];
    const result = summarizeWorkerPay(payRows, holidays, role, [{ start: date, end: date }], through);
    return result.days || result.pendingDays || result.holidayMinutes ? [{ date, ...result }] : [];
  });
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">CONTROL DE JORNADA</span>
          <h2>Mis horas</h2>
          <p>{workerName ? `${workerName} · ${role}` : "Pago estimado y marcaciones del período."}</p>
        </div>
      </section>
      {error && (
        <div className="module-error">
          <WarningCircle size={20} />
          {error}
        </div>
      )}
      <section className="panel billing-period-filter worker-pay-period"><label>Período de pago<select value={periodStart} onChange={event => {
        setLoading(true);
        calendar.selectPeriod(event.target.value);
      }}>{calendar.periods.map(period => <option value={period.start} key={period.start}>{period.label}</option>)}</select></label></section>
      {!loading && !calendar.loading && !error && !excluded && <section className="panel weekly-pay-detail pay-estimate">
        <div className="panel-title">
          <div aria-live="polite">
            <span>{settlement ? "Pago realizado" : "Pago estimado"}</span>
            <h3>S/ {(settlement?.amount_paid ?? weekly.totalPay).toFixed(2)}</h3>
            {settlement ? <small>Pagado el {payDateLabel(settlement.paid_on)} · Saldo S/ 0.00</small>
              : <small>{formatPayMinutes(weekly.recognizedMinutes)} · {selectedWeeks.length} de {workerPayWeeks.length} semanas</small>}
          </div>
          {weekly.pendingDays > 0 && <b className="status amber-status">{weekly.pendingDays} {weekly.pendingDays === 1 ? "salida pendiente" : "salidas pendientes"}</b>}
        </div>
        {weekly.adjustmentMinutes > 0 && <div className="pay-adjustment">
          <div><strong>Adicional por corrección</strong><b>+ S/ {weekly.adjustmentPay.toFixed(2)}</b></div>
          <p>{formatPayMinutes(weekly.adjustmentMinutes)} a S/ {formatHourlyRate(weekly.rate)} por hora</p>
          <small>Ya está incluido en el pago. Se suma una sola vez al período y no modifica tus marcaciones ni tus comidas.</small>
        </div>}
      </section>}
      <PendingAttendanceCorrections userId={userId} today={today} />
      {!loading && !calendar.loading && !error && !excluded && <details className="panel weekly-pay-detail worker-disclosure">
        <summary>Desglose del pago por semana</summary>
        <p className="report-description">{settlement ? "El pago está cerrado. El desglose incluye los feriados del período." : "Marca las semanas que quieras sumar. Se incluyen las jornadas cerradas hasta hoy."}{weekly.adjustmentMinutes > 0 && " El adicional se suma una sola vez al período."}</p>
        <div className="week-options">
          {workerPayWeeks.map(week => {
            const selected = selectedWeeks.includes(week.start);
            const summary = summarizeWorkerPay(payRows, holidays, role, [week], through);
            return <label className={selected ? "selected" : ""} key={week.start}>
              <input type="checkbox" checked={selected} disabled={Boolean(settlement)} onChange={() => toggleWeek(week.start)} />
              <span>{payDateLabel(week.start)} al {payDateLabel(week.end)}</span>
              <strong>{Math.floor(summary.recognizedMinutes / 60)}h {summary.recognizedMinutes % 60}m · S/ {summary.totalPay.toFixed(2)}</strong>
            </label>;
          })}
        </div>
        <div className="report-summary" aria-live="polite">
          <div><span>Horas reconocidas</span><strong>{Math.floor(weekly.recognizedMinutes / 60)}h {weekly.recognizedMinutes % 60}m</strong></div>
          <div><span>Pago por horas</span><strong>S/ {weekly.basePay.toFixed(2)}</strong><small>S/ {formatHourlyRate(weekly.rate)} por hora</small></div>
          <div><span>Almuerzos reconocidos</span><strong>{weekly.lunches} · S/ {weekly.lunchPay.toFixed(2)}</strong></div>
          <div><span>Cenas reconocidas</span><strong>{weekly.dinners} · S/ {weekly.dinnerPay.toFixed(2)}</strong></div>
          <div><span>Horas extra</span><strong>{Math.floor(weekly.extraMinutes / 60)}h {weekly.extraMinutes % 60}m</strong></div>
          <div><span>Horas de feriados</span><strong>{Math.floor(weekly.holidayMinutes / 60)}h {weekly.holidayMinutes % 60}m</strong></div>
        </div>
        <p className="report-description">Se descuentan los descansos registrados. Las horas extra mantienen la tarifa del cargo después de las primeras 8 horas. Por cada jornada cerrada se suman S/ 20 de almuerzo al superar 10 horas netas y otros S/ 20 de cena al superar 12.</p>
        {dailyPay.length > 0 && <details>
          <summary>Ver pago estimado por día</summary>
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th>Fecha</th><th>Horas reconocidas</th><th>Almuerzo</th><th>Cena</th><th>Estimado</th></tr></thead>
            <tbody>{dailyPay.map(row => <tr key={row.date}>
              <td>{payDateLabel(row.date)}{row.holidayMinutes > 0 && <small> · Feriado</small>}</td>
              <td>{Math.floor(row.recognizedMinutes / 60)}h {row.recognizedMinutes % 60}m</td>
              <td>S/ {row.lunchPay.toFixed(2)}</td>
              <td>S/ {row.dinnerPay.toFixed(2)}</td>
              <td>{row.pendingDays > 0 && !row.totalPay ? "Salida pendiente" : `S/ ${row.totalPay.toFixed(2)}`}</td>
            </tr>)}</tbody>
          </table></div>
        </details>}
      </details>}
      {historyError && <div className="module-error"><WarningCircle size={20} />{historyError}</div>}
      <section className="panel data-panel">
        <div className="panel-title"><div><span>HISTÓRICO IMPORTADO</span><h3>Horas semanales desde marzo</h3></div><b className="status green-status">Google Sheets</b></div>
        {!loading && !historyError && (importedHours.length ? <div className="table-scroll"><table className="data-table">
          <thead><tr><th>Semana</th><th>Horas</th><th>Fuente</th></tr></thead>
          <tbody>{importedHours.map(row => <tr key={row.id}><td>{row.week_start}</td><td><strong>{Math.floor(row.worked_minutes / 60)}h {row.worked_minutes % 60}m</strong></td><td>{row.source_value || "Google Sheets"}</td></tr>)}</tbody>
        </table></div> : <div className="empty-state">Aún no hay horas históricas sincronizadas.</div>)}
      </section>
      <section className="panel data-panel">
        {loading ? (
          <div className="empty-state">
            <SpinnerGap className="spin" size={28} />
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Ingreso</th>
                  <th>Salida</th>
                  <th>Descanso</th>
                  <th>Duración</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {!payRows.length && !error && <tr><td colSpan={6}>Sin marcaciones en este período.</td></tr>}
                {payRows.map((r) => {
                  const duration =
                    r.clock_in && r.clock_out
                      ? Math.max(
                          0,
                          (new Date(r.clock_out).getTime() -
                            new Date(r.clock_in).getTime()) /
                            60000 -
                            r.break_minutes,
                        )
                      : 0;
                  return (
                    <tr key={r.id}>
                      <td>{r.work_date}</td>
                      <td>
                        {r.clock_in
                          ? new Date(r.clock_in).toLocaleTimeString("es-PE", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td>
                        {r.clock_out
                          ? new Date(r.clock_out).toLocaleTimeString("es-PE", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td>{r.break_minutes} min</td>
                      <td>
                        {Math.floor(duration / 60)}h {Math.round(duration % 60)}
                        m
                      </td>
                      <td>
                        <b className="table-status">{r.status}</b>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

function LegacyAdminWorkHoursReport(){
  const {year}=useReportingYear(),range=yearRange(year);
  const [hours,setHours]=useState<ImportedWorkHour[]>([]),[people,setPeople]=useState<Record<string,string>>({}),[worker,setWorker]=useState(""),[selected,setSelected]=useState<string[]>([]),[lunches,setLunches]=useState<Record<string,number>>({}),[role,setRole]=useState<"Chofer"|"Auxiliar">("Chofer"),[error,setError]=useState("");
  useEffect(()=>{if(!supabase)return;void Promise.all([
    supabase.from("imported_work_hours").select("id,user_id,worker_label,week_start,worked_minutes,source_value").gte("week_start",range.start).lte("week_start",range.end).order("week_start",{ascending:false}),
    supabase.from("profiles").select("id,full_name,email"),
  ]).then(([h,p])=>{if(h.error||p.error)setError(h.error?.message||p.error?.message||"No se pudo cargar el reporte.");else{const loaded=(h.data||[]) as ImportedWorkHour[],names=Object.fromEntries((p.data||[]).map(item=>[item.id,item.full_name||item.email||"Trabajador"]));setHours(loaded);setPeople(names);setWorker(current=>current||loaded.find(item=>item.user_id)?.user_id||"")}})},[range.start,range.end]);
  const workers=useMemo(()=>[...new Set(hours.map(row=>row.user_id).filter((id):id is string=>Boolean(id)))],[hours]);
  const workerHours=useMemo(()=>hours.filter(row=>row.user_id===worker),[hours,worker]);
  useEffect(()=>{setSelected(workerHours.slice(0,5).map(row=>row.id));setLunches({})},[worker,workerHours.length]);
  const minutes=workerHours.filter(row=>selected.includes(row.id)).reduce((sum,row)=>sum+row.worked_minutes,0),lunchCount=selected.reduce((sum,id)=>sum+(lunches[id]||0),0),rate=hourlyRateForRole(role),basePay=minutes/60*rate,lunchPay=lunchCount*20,totalPay=basePay+lunchPay;
  const toggle=(id:string)=>setSelected(current=>current.includes(id)?current.filter(value=>value!==id):current.length<5?[...current,id]:current);
  return <section className="panel admin-hours-report"><div className="panel-title"><div><span>REPORTE DE HORAS Y SUELDO</span><h3>Cálculo semanal del personal</h3></div><b className="status blue-status">Hasta 4 semanas</b></div>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}<div className="admin-hours-controls"><label>Trabajador<select value={worker} onChange={event=>setWorker(event.target.value)}>{workers.map(id=><option value={id} key={id}>{people[id]||hours.find(row=>row.user_id===id)?.worker_label||"Trabajador"}</option>)}</select></label><label>Cargo<select value={role} onChange={event=>setRole(event.target.value as "Chofer"|"Auxiliar")}><option>Chofer</option><option>Auxiliar</option></select></label></div><div className="report-summary"><div><span>Horas seleccionadas</span><strong>{Math.floor(minutes/60)}h {minutes%60}m</strong></div><div><span>Pago base · S/ {formatHourlyRate(rate)}/h</span><strong>S/ {basePay.toFixed(2)}</strong></div><div><span>{lunchCount} almuerzos</span><strong>S/ {lunchPay.toFixed(2)}</strong></div><div><span>Total calculado</span><strong>S/ {totalPay.toFixed(2)}</strong></div></div><div className="week-options admin-week-options">{workerHours.map(row=>{const checked=selected.includes(row.id);return <label className={checked?"selected":""} key={row.id}><input type="checkbox" checked={checked} disabled={!checked&&selected.length>=4} onChange={()=>toggle(row.id)}/><span>Semana del {new Date(`${row.week_start}T12:00:00`).toLocaleDateString("es-PE",{day:"2-digit",month:"short",year:"numeric"})}</span><strong>{Math.floor(row.worked_minutes/60)}h {row.worked_minutes%60}m</strong>{checked&&<span className="lunch-count">Almuerzos <input type="number" min="0" max="6" value={lunches[row.id]||0} onClick={event=>event.stopPropagation()} onChange={event=>setLunches(current=>({...current,[row.id]:Math.min(6,Math.max(0,Number(event.target.value)||0))}))}/></span>}</label>})}</div></section>
}

export function AdminWorkHoursReport({ onViewAttendance }: { onViewAttendance: (selection: AttendanceSelection) => void }) {
  const calendar = usePayCalendar();
  const { today, period } = calendar;
  const [staff, setStaff] = useState<AdminStaff[]>([]);
  const [adjustments, setAdjustments] = useState<PayAdjustment[]>([]);
  const [rows, setRows] = useState<AdminAttendance[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [payError, setError] = useState("");
  const error = calendar.error || payError;
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!supabase || calendar.loading) return;
    let cancelled = false;
    const client = supabase;
    const load = async () => {
      const [users, attendance, credits, corrections] = await Promise.all([
        client.rpc("admin_list_users"),
        client.from("time_entries").select("user_id,work_date,clock_in,clock_out,break_minutes,status").gte("work_date", period.start).lte("work_date", period.end),
        client.from("holidays").select("holiday_date,name,credited_hours").eq("active", true).gte("holiday_date", period.start).lte("holiday_date", period.end),
        client.from("pay_period_adjustments").select("user_id,minutes").eq("period_start", period.start),
      ]);
      if (cancelled) return;
      setError((users.error || attendance.error || credits.error || corrections.error)?.message || "");
      setAdjustments(corrections.data || []);
      setStaff((users.data || []) as AdminStaff[]);
      setRows((attendance.data || []) as AdminAttendance[]);
      setHolidays((credits.data || []) as Holiday[]);
      setLoading(false);
    };
    void load();
    const channel = client.channel("admin-pay-period").on("postgres_changes", { event: "*", schema: "public", table: "time_entries" }, () => void load()).on("postgres_changes", { event: "*", schema: "public", table: "holidays" }, () => void load()).subscribe();
    return () => { cancelled = true; void client.removeChannel(channel); };
  }, [period, calendar.loading]);
  const payroll = staff.flatMap(person => {
    if (person.role !== "Chofer" && person.role !== "Auxiliar") return [];
    if (calendar.excluded.has(person.id)) return [];
    const settlement = calendar.paid.get(person.id);
    const entries = rows.filter(row => row.user_id === person.id);
    const minutes = adjustments.find(item => item.user_id === person.id)?.minutes ?? 0;
    if (!person.active && !entries.length && !minutes && !settlement) return [];
    return [{ person, settlement, ...summarizeWorkerPay(entries, holidays, person.role, period.weeks, settlement?.period_end ?? today, minutes) }];
  });
  return <section className="panel admin-hours-report">
    <div className="panel-title"><div><h3>Pago por semanas</h3><p>{period.weeks.length} semanas · {period.label}</p></div></div>
    <div className="admin-hours-controls"><label>Período de pago<select value={period.start} onChange={event => { setLoading(true); calendar.selectPeriod(event.target.value); }}>
      {calendar.periods.map(item => <option key={item.start} value={item.start}>{item.label}</option>)}
    </select></label></div>
    {["2026-11-30", "2027-01-04"].includes(period.start) && <p className="report-description">
      Los días 2 y 3 de enero quedan fuera de estos cortes. Si hay marcaciones en esas fechas, revísalas antes de liquidar.
    </p>}
    {loading || calendar.loading ? <p>Cargando marcaciones…</p> : error ? <p className="module-error">{error}</p> : <>
      {payroll.length ? <div className="individual-pay-grid">
        {payroll.map(row => <article className="individual-pay" key={row.person.id}>
          <h4>{row.person.full_name || row.person.email || "Trabajador"}</h4>
          <p>{row.person.role}</p>
          <div><span>{row.settlement ? "Pago realizado" : "Pago estimado"}</span> <strong>S/ {(row.settlement?.amount_paid ?? row.totalPay).toFixed(2)}</strong></div>
          {row.settlement && <small>Pagado el {payDateLabel(row.settlement.paid_on)} · Saldo S/ 0.00</small>}
          <small>{Math.floor(row.recognizedMinutes / 60)} h {row.recognizedMinutes % 60} min reconocidos</small>
          {row.adjustmentMinutes > 0 && <small>Incluye {formatPayMinutes(row.adjustmentMinutes)} de corrección (+ S/ {row.adjustmentPay.toFixed(2)})</small>}
          <small>{row.lunches} almuerzo{row.lunches === 1 ? "" : "s"} (S/ {row.lunchPay.toFixed(2)})</small>
          <small>{row.dinners} cena{row.dinners === 1 ? "" : "s"} (S/ {row.dinnerPay.toFixed(2)})</small>
          {row.pendingDays > 0 && <button type="button" className="secondary" onClick={() => onViewAttendance({ userId: row.person.id, name: row.person.full_name || row.person.email || "Trabajador", start: period.start, end: period.end < today ? period.end : today })}>Ver {row.pendingDays} salida{row.pendingDays === 1 ? "" : "s"} pendiente{row.pendingDays === 1 ? "" : "s"}</button>}
        </article>)}
      </div> : <p>No hay trabajadores para mostrar en este período.</p>}
    </>}
  </section>;
}

export function TeamDirectory() {
  const [rows, setRows] = useState<Profile[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    if (!supabase) return;
    void supabase
      .from("profiles")
      .select("id,full_name,email,phone")
      .eq("active", true)
      .order("full_name")
      .then((r) => {
        if (r.error) setError(r.error.message);
        else setRows((r.data || []) as Profile[]);
        setLoading(false);
      });
  }, []);
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">PERSONAL ACTIVO</span>
          <h2>Directorio del equipo</h2>
          <p>Consulta al personal disponible para las operaciones.</p>
        </div>
      </section>
      {error && (
        <div className="module-error">
          <WarningCircle size={20} />
          {error}
        </div>
      )}
      <section className="team-directory">
        {loading ? (
          <div className="empty-state">
            <SpinnerGap className="spin" size={28} />
          </div>
        ) : (
          rows.map((p) => (
            <article className="panel directory-card" key={p.id}>
              <UserCircle size={38} />
              <div>
                <strong>{p.full_name || "Usuario DCS"}</strong>
                <span>{p.email || "Sin correo"}</span>
                <small>{p.phone || "Sin teléfono"}</small>
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  );
}

type AttendanceEntry = {
  id: string; user_id: string; work_date: string; clock_in: string | null; clock_out: string | null; status: string;
  clock_in_lat: number | null; clock_in_lng: number | null; clock_in_accuracy: number | null; clock_in_photo: string | null;
  clock_out_lat: number | null; clock_out_lng: number | null; clock_out_accuracy: number | null; clock_out_photo: string | null;
};
type AttendanceCorrection={id:string;user_id:string;time_entry_id:string;correction_type:string;proposed_time:string|null;reason:string;original_clock_in:string|null;original_clock_out:string|null;status:string;created_at:string};

export function AttendanceManagement() {
  const {year}=useReportingYear(),range=yearRange(year);
  const [rows, setRows] = useState<AttendanceEntry[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [corrections,setCorrections]=useState<AttendanceCorrection[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingPhoto, setOpeningPhoto] = useState("");
  const [reviewingCorrection,setReviewingCorrection]=useState("");
  const [error, setError] = useState("");
  const load=useCallback(async()=>{
    if (!supabase) return;
    setLoading(true);setError("");
    const [entries,profiles,requests]=await Promise.all([
      supabase.from("time_entries").select("id,user_id,work_date,clock_in,clock_out,status,clock_in_lat,clock_in_lng,clock_in_accuracy,clock_in_photo,clock_out_lat,clock_out_lng,clock_out_accuracy,clock_out_photo").gte("work_date",range.start).lte("work_date",range.end).order("work_date", { ascending: false }).limit(500),
      supabase.from("profiles").select("id,full_name,email"),
      supabase.from("attendance_correction_requests").select("id,user_id,time_entry_id,correction_type,proposed_time,reason,original_clock_in,original_clock_out,status,created_at").eq("status","Pendiente").order("created_at",{ascending:false}),
    ]);
    if (entries.error || profiles.error || requests.error) setError(entries.error?.message || profiles.error?.message || requests.error?.message || "No se pudieron cargar las marcaciones.");
    else {
      setRows((entries.data || []) as AttendanceEntry[]);
      setPeople(Object.fromEntries((profiles.data || []).map(profile => [profile.id, profile.full_name || profile.email || "Usuario DCS"])));
      setCorrections((requests.data||[]) as AttendanceCorrection[]);
    }
    setLoading(false);
  },[range.start,range.end]);
  useEffect(() => {
    void load();
    if(!supabase)return;
    const client=supabase;
    const channel=client.channel("attendance-management-live").on("postgres_changes",{event:"*",schema:"public",table:"time_entries"},()=>void load()).on("postgres_changes",{event:"*",schema:"public",table:"attendance_correction_requests"},()=>void load()).subscribe();
    return()=>{void client.removeChannel(channel)};
  }, [load]);
  async function openPhoto(path: string) {
    if (!supabase) return;
    const photoWindow=window.open("","_blank");
    if(!photoWindow){setError("El navegador bloqueó la evidencia. Habilita las ventanas emergentes para DCS.");return}
    setOpeningPhoto(path);setError("");photoWindow.document.title="Cargando evidencia…";
    const { data, error: photoError } = await supabase.storage.from("attendance-evidence").createSignedUrl(path, 60);
    if (photoError){photoWindow.close();setError(`No se pudo abrir la evidencia: ${photoError.message}`)}else{photoWindow.opener=null;photoWindow.location.href=data.signedUrl}
    setOpeningPhoto("");
  }
  async function reviewCorrection(request:AttendanceCorrection,approve:boolean){
    if(!supabase)return;
    let note:string|null=null;
    if(approve){if(!window.confirm(`¿Aplicar la corrección de ${request.correction_type.toLowerCase()} solicitada por ${people[request.user_id]||"el trabajador"}?`))return}
    else{note=window.prompt("Motivo del rechazo:")?.trim()||null;if(!note)return}
    setReviewingCorrection(request.id);setError("");
    const result=await supabase.rpc("review_attendance_correction",{request_id:request.id,approve,admin_note:note});
    if(result.error)setError(result.error.message);else await load();
    setReviewingCorrection("");
  }
  const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
  return <main className="content"><section className="welcome"><div><span className="live-dot">AUDITORÍA DE ASISTENCIA</span><h2>Marcaciones del personal</h2><p>Ubicación, precisión GPS y evidencia de entrada y salida.</p></div><button className="primary" disabled={loading} onClick={()=>void load()}><ArrowsClockwise className={loading?"spin":""} size={19}/>{loading?"Actualizando…":"Actualizar"}</button></section>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}{corrections.length>0&&<section className="panel correction-panel"><div className="panel-title"><div><span>CORRECCIONES SOLICITADAS</span><h3>{corrections.length} pendientes de revisión</h3></div></div>{corrections.map(request=><article className="correction-row" key={request.id}><div><strong>{people[request.user_id]||"Usuario DCS"} · {request.correction_type}</strong><span>Original: {request.correction_type==="Entrada"&&request.original_clock_in?new Date(request.original_clock_in).toLocaleString("es-PE"):request.original_clock_out?new Date(request.original_clock_out).toLocaleString("es-PE"):"Sin registro"}</span><span>Solicita: {request.proposed_time?new Date(request.proposed_time).toLocaleString("es-PE"):"Reabrir jornada"}</span><p>{request.reason}</p></div><div className="row-actions"><button disabled={reviewingCorrection===request.id} onClick={()=>void reviewCorrection(request,true)}>Aprobar</button><button disabled={reviewingCorrection===request.id} className="reject" onClick={()=>void reviewCorrection(request,false)}>Rechazar</button></div></article>)}</section>}<section className="panel data-panel">{loading?<div className="empty-state"><SpinnerGap className="spin" size={28}/>Cargando marcaciones…</div>:<div className="table-scroll"><table className="data-table attendance-table"><thead><tr><th>Fecha</th><th>Trabajador</th><th>Entrada</th><th>Evidencia entrada</th><th>Salida</th><th>Evidencia salida</th><th>Estado</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td>{row.work_date}</td><td><strong>{people[row.user_id]||"Usuario DCS"}</strong></td><td>{row.clock_in?new Date(row.clock_in).toLocaleTimeString("es-PE",{hour:"2-digit",minute:"2-digit"}):"—"}{row.clock_in_lat!=null&&row.clock_in_lng!=null&&<a className="map-link" href={mapLink(row.clock_in_lat,row.clock_in_lng)} target="_blank" rel="noopener noreferrer"><MapPin size={14}/>Mapa · ±{Math.round(row.clock_in_accuracy||0)} m</a>}</td><td>{row.clock_in_photo?<button className="receipt-link" disabled={openingPhoto===row.clock_in_photo} onClick={()=>void openPhoto(row.clock_in_photo!)}><Camera size={14}/> {openingPhoto===row.clock_in_photo?"Abriendo…":"Ver foto"}</button>:"—"}</td><td>{row.clock_out?new Date(row.clock_out).toLocaleTimeString("es-PE",{hour:"2-digit",minute:"2-digit"}):"—"}{row.clock_out_lat!=null&&row.clock_out_lng!=null&&<a className="map-link" href={mapLink(row.clock_out_lat,row.clock_out_lng)} target="_blank" rel="noopener noreferrer"><MapPin size={14}/>Mapa · ±{Math.round(row.clock_out_accuracy||0)} m</a>}</td><td>{row.clock_out_photo?<button className="receipt-link" disabled={openingPhoto===row.clock_out_photo} onClick={()=>void openPhoto(row.clock_out_photo!)}><Camera size={14}/> {openingPhoto===row.clock_out_photo?"Abriendo…":"Ver foto"}</button>:"—"}</td><td><b className="table-status">{row.status}</b></td></tr>)}</tbody></table></div>}</section></main>;
}
