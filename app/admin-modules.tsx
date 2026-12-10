"use client";

import {
  Car,
  CheckCircle,
  CurrencyDollar,
  DownloadSimple,
  Paperclip,
  Plus,
  Receipt,
  SpinnerGap,
  WarningCircle,
} from "@phosphor-icons/react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { currentCashBalance, hasPaidAmountDifference, invoiceCollectedAmount, invoicePendingBalance, readFinancialRows, summarizeCash, summarizeInvoices } from "../lib/financial-summary";
import { dispatchReadyToBill, readDispatchCheckouts } from "../lib/dispatch-billing";
import { limaDate, payDateLabel } from "../lib/worker-pay-period";
import { expenseWeek, sumExpenses } from "../lib/operational-reports";
import { refreshAlertRecords, useAlertRecordFocus, type AlertRecord } from "./alert-record";
import { useReportingYear, yearRange } from "./reporting-year";

const monthOptions=["01","02","03","04","05","06","07","08","09","10","11","12"];
const periodForMonth=(year:number,month:string,yearPeriod:{start:string;end:string})=>month==="all"?yearPeriod:{start:`${year}-${month}-01`,end:new Date(year,Number(month),0).toISOString().slice(0,10)};

type Client = { id: string; name: string };
type BillableService = {
  id: string;
  service_date: string;
  source_plate: string | null;
  source_system: string | null;
  status: string;
  service_assignments: { user_id: string }[];
  merchandise: string | null;
  origin: string | null;
  destination: string | null;
  client_id: string | null;
  clients: { name: string } | null;
  vehicles: { plate: string } | null;
};
type Vehicle = {
  id: string;
  name: string;
  plate: string;
  fuel_type: string;
  current_km: number;
  status: string;
  active: boolean;
};
type Invoice = {
  id: string;
  invoice_number: string | null;
  issue_date: string | null;
  amount_with_tax: number;
  paid_amount: number;
  withholding_amount: number;
  source_system: string | null;
  status: string;
  concept: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  clients: { name: string } | null;
};

function invoiceStatusTone(status: string) {
  const normalized = status.trim().toLocaleLowerCase("es-PE");
  if (normalized === "pagado" || normalized === "facturada") return "invoice-paid";
  if (normalized === "pendiente" || normalized === "no pagado") return "invoice-pending";
  if (normalized === "parcial" || normalized === "pago parcial") return "invoice-partial";
  return "invoice-neutral";
}

function invoicePaymentStatus(invoice: Invoice) {
  const amount = Number(invoice.amount_with_tax) || 0;
  const paid = invoiceCollectedAmount(invoice);
  const status = invoice.status.trim().toLocaleLowerCase("es-PE");

  if (status === "pagado" || (amount > 0 && paid > 0 && invoicePendingBalance(invoice) === 0)) return "Pagado";
  if (status === "parcial" || paid > 0) return "Pago parcial";
  return "No pagado";
}
type Expense = {
  id: string;
  expense_date: string;
  category: string;
  concept: string;
  amount: number;
  status: string;
  receipt_url: string | null;
  vehicles: { name: string; plate: string } | null;
  clients: { name: string } | null;
};
type CashMovement = {
  id: string;
  source_key: string;
  movement_date: string;
  movement_type: "Ingreso" | "Egreso";
  concept: string;
  amount: number;
  updated_at: string;
};

function Notice({ error, message }: { error: string; message: string }) {
  return (
    <>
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
    </>
  );
}

function FinancialSummary({year,month}:{year:number;month:string}){
  const [loading,setLoading]=useState(true),[error,setError]=useState(""),[invoices,setInvoices]=useState<Array<{amount_with_tax:number;clients:{name:string}|null}>>([]),[expenses,setExpenses]=useState<Array<{amount:number;category:string;clients:{name:string}|null}>>([]);
  const period=periodForMonth(year,month,{start:`${year}-01-01`,end:`${year}-12-31`});
  useEffect(()=>{if(!supabase)return;setLoading(true);Promise.all([supabase.from("invoices").select("amount_with_tax,clients(name)").eq("source_system","google_sheets").gte("issue_date",period.start).lte("issue_date",period.end),supabase.from("expenses").select("amount,category,clients(name)").gte("expense_date",period.start).lte("expense_date",period.end).neq("status","Rechazado")]).then(([a,b])=>{if(a.error||b.error)setError(a.error?.message||b.error?.message||"");else{setInvoices((a.data||[]) as unknown as typeof invoices);setExpenses((b.data||[]) as unknown as typeof expenses)}setLoading(false)});},[period.start,period.end]);
  const income=new Map<string,number>(),outgo=new Map<string,number>();invoices.forEach(r=>income.set(r.clients?.name||"Sin cliente",(income.get(r.clients?.name||"Sin cliente")||0)+Number(r.amount_with_tax)));expenses.forEach(r=>outgo.set(r.category,(outgo.get(r.category)||0)+Number(r.amount)));const incomeTotal=[...income.values()].reduce((a,b)=>a+b,0),outgoTotal=[...outgo.values()].reduce((a,b)=>a+b,0);
  return <section className="panel financial-summary"><div className="panel-title"><div><span>RESUMEN FINANCIERO</span><h3>Ingresos por cliente y egresos</h3></div><b>{month==="all"?`Año ${year}`:`${month}/${year}`}</b></div>{error&&<div className="module-error">{error}</div>}{loading?<div className="empty-state"><SpinnerGap className="spin" size={22}/>Calculando resumen…</div>:<div className="financial-summary-grid"><div><h4>Ingresos por cliente</h4>{[...income.entries()].sort((a,b)=>b[1]-a[1]).map(([name,value])=><p key={name}><span>{name}</span><strong>S/ {value.toFixed(2)}</strong></p>)}<b className="financial-total">Total ingresos: S/ {incomeTotal.toFixed(2)}</b></div><div><h4>Egresos</h4>{[...outgo.entries()].sort((a,b)=>b[1]-a[1]).map(([name,value])=><p key={name}><span>{name}</span><strong>S/ {value.toFixed(2)}</strong></p>)}<b className="financial-total">Total egresos: S/ {outgoTotal.toFixed(2)}</b></div></div>}</section>
}

export function BillingManagement({ alert }: { alert?: AlertRecord } = {}) {
  const {year}=useReportingYear(),range=yearRange(year);
  const [month,setMonth]=useState(()=>alert?.date?.startsWith(String(year)) ? alert.date.slice(5,7) : "all");
  const period=periodForMonth(year,month,range);
  const [rows, setRows] = useState<Invoice[]>([]),
    [clients, setClients] = useState<Client[]>([]),
    [billableServices, setBillableServices] = useState<BillableService[]>([]);
  const [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [uploadingId, setUploadingId] = useState("");
  useAlertRecordFocus(alert?.id, loading);
  const [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [clientFilter, setClientFilter] = useState("all");
  const pendingDialog = useRef<HTMLDialogElement>(null);
  const billableDialog = useRef<HTMLDialogElement>(null);
  const [dispatchDate, setDispatchDate] = useState("");
  const [dispatchLoadFailed, setDispatchLoadFailed] = useState(false);
  const [today, setToday] = useState(limaDate);
  const [checkouts, setCheckouts] = useState<{service_id: string | null; user_id: string}[]>([]);
  const billingRequest = useRef(0);
  const [billingLoadFailed, setBillingLoadFailed] = useState(false);
  const [form, setForm] = useState({
    service_id: "",
    invoice_number: "",
    issue_date: new Date().toISOString().slice(0, 10),
    client_id: "",
    amount_with_tax: "",
    concept: "",
    status: "Pendiente",
  });
  const load = useCallback(async (background = false) => {
    if (!supabase) return;
    const request = ++billingRequest.current;
    if (!background) setLoading(true);
    const businessDate = limaDate();
    const [a, b, c, attendance] = await Promise.all([
      readFinancialRows((start, end) => supabase!
        .from("invoices")
        .select(
          "id,invoice_number,issue_date,amount_with_tax,paid_amount,withholding_amount,source_system,status,concept,attachment_path,attachment_name,clients(name)",
        )
        .eq("source_system", "google_sheets")
        .neq("status", "Anulada")
        .not("invoice_number", "is", null)
        .neq("invoice_number", "")
        .gte("issue_date",period.start)
        .lte("issue_date",period.end)
        .order("issue_date", { ascending: false }).order("id").range(start, end)),
      supabase
        .from("clients")
        .select("id,name")
        .eq("active", true)
        .order("name"),
      readFinancialRows((start, end) => supabase!
        .from("services")
        .select("id,service_date,source_plate,source_system,status,service_assignments(user_id),merchandise,origin,destination,client_id,clients(name),vehicles(plate)")
        .neq("status", "Cancelado")
        .eq("invoiced", false)
        .gte("service_date",period.start)
        .lte("service_date",period.end)
        .order("service_date", { ascending: false }).order("id").range(start, end)),
      readDispatchCheckouts(supabase, businessDate),
    ]);
    if (request !== billingRequest.current) return;
    setBillingLoadFailed(Boolean(a.error));
    setDispatchLoadFailed(Boolean(c.error));
    setToday(businessDate);
    setCheckouts(attendance.data || []);
    if (!c.error) setBillableServices((c.data || []) as unknown as BillableService[]);
    if (!a.error) setRows(((a.data || []) as unknown as Invoice[]).filter(row => row.invoice_number?.trim()));
    if (!b.error) setClients((b.data || []) as Client[]);
    if (a.error || b.error || c.error || attendance.error)
      setError(a.error?.message || b.error?.message || c.error?.message || attendance.error?.message || "");
    setLoading(false);
  }, [period.start,period.end]);
  useEffect(() => {
    void load();
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel("billing-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices" }, () => void load(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "services" }, () => void load(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "time_entries" }, () => void load(true))
      .subscribe();
    const timer = window.setInterval(() => void load(true), 30000);
    return () => {
      billingRequest.current++;
      window.clearInterval(timer);
      void client.removeChannel(channel);
    };
  }, [load]);
  async function openInvoiceFile(path: string) {
    if (!supabase) return;
    const invoiceWindow = window.open("", "_blank");
    if (!invoiceWindow) { setError("El navegador bloqueó la ventana de la factura."); return; }
    invoiceWindow.document.title = "Cargando factura…";
    const { data, error: signError } = await supabase.storage.from("invoice-files").createSignedUrl(path, 300);
    if (signError) { invoiceWindow.close(); setError(`No se pudo abrir la factura: ${signError.message}`); }
    else { invoiceWindow.opener = null; invoiceWindow.location.href = data.signedUrl; }
  }

  async function attachInvoice(row: Invoice, file: File) {
    if (!supabase) return;
    const allowed = ['application/pdf'];
    if (!allowed.includes(file.type)) { setError('Adjunta únicamente archivos PDF.'); return; }
    if (file.size > 15 * 1024 * 1024) { setError('La factura no puede superar 15 MB.'); return; }
    setUploadingId(row.id); setError(''); setMessage('');
    const { data } = await supabase.auth.getUser();
    const path = [data.user?.id || 'admin', row.id, crypto.randomUUID() + '-' + file.name.replace(/[^a-zA-Z0-9._-]/g, '_')].join('/');
    const upload = await supabase.storage.from('invoice-files').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setError('No se pudo adjuntar la factura: ' + upload.error.message); setUploadingId(''); return; }
    const update = await supabase.from('invoices').update({ attachment_path: path, attachment_name: file.name, updated_at: new Date().toISOString() }).eq('id', row.id);
    if (update.error) { await supabase.storage.from('invoice-files').remove([path]); setError('No se pudo guardar el adjunto: ' + update.error.message); }
    else { setMessage('Factura adjuntada correctamente.'); await load(); }
    setUploadingId('');
  }
  const invoiceClients = [...new Set([...rows, ...billableServices].map(row => row.clients?.name || "Sin cliente"))].sort((a,b)=>a.localeCompare(b,"es-PE")),
    visibleRows = rows.filter(row => clientFilter === "all" || (row.clients?.name || "Sin cliente") === clientFilter),
    { billed: total, pending } = summarizeInvoices(visibleRows);
  const clientDispatches = billableServices.filter(service =>
    clientFilter === "all" || (service.clients?.name || "Sin cliente") === clientFilter);
  const dispatchDates = [...new Set(clientDispatches.map(service => service.service_date))];
  const selectedDispatchDate = dispatchDates.includes(dispatchDate) ? dispatchDate : "";
  const visibleDispatches = clientDispatches.filter(service =>
    !selectedDispatchDate || service.service_date === selectedDispatchDate);
  const readyDispatchCount = clientDispatches.filter(service => dispatchReadyToBill(service, today, checkouts)).length;
  const readyVisibleCount = visibleDispatches.filter(service => dispatchReadyToBill(service, today, checkouts)).length;
  const selectionLabel = `${month === "all" ? `Todo el año ${year}` : `${month}/${year}`} · ${clientFilter === "all" ? "Todos los clientes" : clientFilter}`;
  const pendingRows = visibleRows
    .map(invoice => ({ invoice, balance: invoicePendingBalance(invoice) }))
    .filter(({ balance }) => balance > 0);
  const formatAmount = (amount: number) => `S/ ${amount.toLocaleString("es-PE", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })}`;
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">CONTROL FINANCIERO</span>
          <h2>Facturación</h2>
          <p>Registro y seguimiento de comprobantes por cliente.</p>
        </div>
        <div className="billing-summary-actions">
          <button type="button" className="primary" onClick={() => pendingDialog.current?.showModal()}>
            <Receipt size={19} /> Ver facturas pendientes
          </button>
          <button type="button" className="secondary" onClick={() => {
            setDispatchDate("");
            billableDialog.current?.showModal();
          }}>
            Ver despachos por facturar
          </button>
        </div>
      </section>
      <dialog ref={pendingDialog} className="action-modal invoice-pending-dialog" aria-labelledby="invoice-pending-title">
        <button type="button" className="secondary invoice-pending-close" onClick={() => pendingDialog.current?.close()}>
          Cerrar
        </button>
        <h3 id="invoice-pending-title">Facturas pendientes de cobro</h3>
        <p className="report-description">{selectionLabel}</p>
        {loading ? <p role="status">Cargando facturas…</p> : billingLoadFailed ? (
          <p role="alert">No se pudo cargar el resumen de facturas.</p>
        ) : pendingRows.length === 0 ? (
          <p>No hay facturas pendientes para estos filtros.</p>
        ) : (
          <>
            <p><strong>{formatAmount(pending)}</strong> por cobrar en {pendingRows.length} {pendingRows.length === 1 ? "factura" : "facturas"}.</p>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Detalle de facturas pendientes">
              <table className="data-table">
                <thead><tr><th>Emisión</th><th>Factura</th><th>Cliente</th><th>Facturado</th><th>Detracción</th><th>Cobrado</th><th>Saldo</th><th>Pago</th></tr></thead>
                <tbody>
                  {pendingRows.map(({ invoice, balance }) => {
                    const status = invoicePaymentStatus(invoice);
                    return (
                      <tr key={invoice.id}>
                        <td>{invoice.issue_date || "—"}</td>
                        <td>{invoice.invoice_number || invoice.concept || "—"}</td>
                        <td>{invoice.clients?.name || "Sin cliente"}</td>
                        <td>{formatAmount(Number(invoice.amount_with_tax))}</td>
                        <td>{formatAmount(Number(invoice.withholding_amount) || 0)}</td>
                        <td>{formatAmount(invoiceCollectedAmount(invoice))}</td>
                        <td><strong>{formatAmount(balance)}</strong></td>
                        <td><b className={`table-status ${invoiceStatusTone(status)}`}>{status}</b></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </dialog>
      <dialog ref={billableDialog} className="action-modal invoice-pending-dialog" aria-labelledby="dispatch-billing-title">
        <button type="button" className="secondary invoice-pending-close" onClick={() => billableDialog.current?.close()}>
          Cerrar
        </button>
        <h3 id="dispatch-billing-title">Despachos pendientes de facturar</h3>
        <p className="report-description">{selectionLabel}</p>
        {loading ? <p role="status">Cargando despachos…</p> : dispatchLoadFailed ? (
          <p role="alert">No se pudo cargar el resumen de despachos.</p>
        ) : clientDispatches.length === 0 ? (
          <p>No hay despachos sin facturar para estos filtros.</p>
        ) : (
          <>
            <label>
              Fecha de despacho
              <select value={selectedDispatchDate} onChange={event => setDispatchDate(event.target.value)}>
                <option value="">Todas las fechas del periodo</option>
                {dispatchDates.map(date => <option key={date} value={date}>{date}</option>)}
              </select>
            </label>
            <p role="status"><strong>{readyVisibleCount}</strong> pendientes de facturar · {visibleDispatches.length - readyVisibleCount} por cerrar</p>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Detalle de despachos pendientes">
              <table className="data-table">
                <thead><tr><th>Fecha</th><th>Cliente</th><th>Entrega</th><th>Destino</th><th>Placa</th><th>Facturación</th></tr></thead>
                <tbody>
                  {visibleDispatches.map(service => (
                    <tr key={service.id}>
                      <td>{service.service_date}</td>
                      <td>{service.clients?.name || "Sin cliente"}</td>
                      <td>{service.merchandise || "—"}</td>
                      <td>{service.destination || "—"}</td>
                      <td>{service.source_plate || service.vehicles?.plate || "—"}</td>
                      <td>{dispatchReadyToBill(service, today, checkouts) ? "Pendiente de facturar" : "Por cerrar"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </dialog>
      <Notice error={error} message={message} />
      <section className="panel billing-period-filter invoice-period-filter"><label>Periodo de facturación<select value={month} onChange={event=>{setMonth(event.target.value);setClientFilter("all")}}><option value="all">Todo el año {year}</option>{monthOptions.map(value=><option value={value} key={value}>{new Date(2000,Number(value)-1,1).toLocaleDateString("es-PE",{month:"long"})} {year}</option>)}</select></label><label>Cliente<select value={clientFilter} onChange={event=>setClientFilter(event.target.value)}><option value="all">Todos los clientes</option>{invoiceClients.map(name=><option value={name} key={name}>{name}</option>)}</select></label></section>
      <FinancialSummary year={year} month={month} />
      <section className="metrics-grid compact">
        <article className="metric blue">
          <span>Total registrado</span>
          <strong>
            S/ {total.toLocaleString("es-PE", { minimumFractionDigits: 2 })}
          </strong>
        </article>
        <article className="metric amber">
          <span>Saldo pendiente</span>
          <strong>
            S/ {pending.toLocaleString("es-PE", { minimumFractionDigits: 2 })}
          </strong>
        </article>
        <article className="metric purple">
          <span>Servicios por facturar</span>
          <strong>{loading || dispatchLoadFailed ? "—" : readyDispatchCount}</strong>
        </article>
      </section>

      {alert?.kind === "billable" && !loading && billableServices.filter(service => service.id === alert.id).map(service =>
        <section key={service.id} id={"alert-record-" + service.id} tabIndex={-1} className="panel alert-record-highlight">
          <h3>Entrega pendiente de facturar</h3>
          <p>{service.service_date} · {service.clients?.name || "Sin cliente"} · {service.vehicles?.plate || "Sin unidad"}</p>
          <p>{service.destination || service.merchandise || "Sin detalle"}</p>
        </section>
      )}
      <DataTable loading={loading} empty="No hay facturas registradas.">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Número</th>
            <th>Cliente</th>
            <th>Concepto</th>
            <th>Importe</th>
            <th>Factura</th>
            <th>Pago</th>
            <th>Archivo</th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((r) => (
            <tr key={r.id} id={"alert-record-" + r.id} tabIndex={alert?.id === r.id ? -1 : undefined} className={alert?.id === r.id ? "alert-record-highlight" : undefined}>
              <td>{r.issue_date || "—"}</td>
              <td>{r.invoice_number || "—"}</td>
              <td>{r.clients?.name || "—"}</td>
              <td>{r.concept || "—"}</td>
              <td>S/ {Number(r.amount_with_tax).toFixed(2)}</td>
              <td>
                <b className={`table-status ${invoiceStatusTone(r.attachment_path ? "Facturada" : "Sin PDF")}`}>{r.attachment_path ? "Facturada" : "Sin PDF"}</b>
              </td>
              <td>
                <b className={`table-status ${invoiceStatusTone(invoicePaymentStatus(r))}`}>{invoicePaymentStatus(r)}</b>
                <div>S/ {Number(r.paid_amount || 0).toFixed(2)} cobrados</div>
                {hasPaidAmountDifference(r) && <small className="negative-value">Importe por conciliar</small>}
              </td>
              <td>
                {r.attachment_path ? <><button className="receipt-link" onClick={() => void openInvoiceFile(r.attachment_path!)}><Paperclip size={14} /> Ver factura</button><label className="invoice-attach-replace">{uploadingId===r.id?"Subiendo…":"Reemplazar"}<input type="file" accept="application/pdf" disabled={uploadingId===r.id} onChange={event => { const file=event.target.files?.[0]; if(file) void attachInvoice(r,file); event.target.value=""; }} /></label></> : <label className="receipt-link invoice-attach-label"><Paperclip size={14} /> {uploadingId===r.id?"Subiendo…":"Adjuntar PDF"}<input type="file" accept="application/pdf" disabled={uploadingId===r.id} onChange={event => { const file=event.target.files?.[0]; if(file) void attachInvoice(r,file); event.target.value=""; }} /></label>}
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </main>
  );
}

function DataTable({
  loading,
  empty,
  children,
}: {
  loading: boolean;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel data-panel">
      {loading ? (
        <div className="empty-state">
          <SpinnerGap className="spin" size={28} />
          Cargando…
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table">{children}</table>
        </div>
      )}
    </section>
  );
}

export function ExpensesManagement({ alert }: { alert?: AlertRecord } = {}) {
  const {year}=useReportingYear(),range=yearRange(year);
  const [month,setMonth]=useState(()=>alert?.date?.startsWith(String(year)) ? alert.date.slice(5,7) : new Date().getFullYear()===year ? String(new Date().getMonth()+1).padStart(2,"0") : "all");
  const period=periodForMonth(year,month,range);
  const [rows, setRows] = useState<Expense[]>([]),
    [cashRows, setCashRows] = useState<CashMovement[]>([]),
    [currentCashRows, setCurrentCashRows] = useState<CashMovement[]>([]),
    [currentCashOpening, setCurrentCashOpening] = useState<{balance_date:string;balance:number;source_key:string}|null>(null),
    [loading, setLoading] = useState(true),
    [downloading, setDownloading] = useState(false),
    [reviewingId, setReviewingId] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [week, setWeek] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  useAlertRecordFocus(alert?.id, loading);
  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [r,cash,currentCash,currentBalance] = await Promise.all([
      readFinancialRows((start, end) => supabase!.from("expenses").select("id,expense_date,category,concept,amount,status,receipt_url,vehicles(name,plate),clients(name)").eq("source_system", "dcs_app").gte("expense_date",period.start).lte("expense_date",period.end).order("expense_date", { ascending: false }).order("id").range(start, end)),
      readFinancialRows((start, end) => supabase!.from("cash_movements").select("id,source_key,movement_date,movement_type,concept,amount,updated_at").gte("movement_date",period.start).lte("movement_date",period.end).order("movement_date", { ascending: false }).order("id").range(start, end)),
      readFinancialRows((start, end) => supabase!.from("cash_movements").select("id,source_key,movement_date,movement_type,concept,amount,updated_at").lte("movement_date",limaDate()).order("movement_date", { ascending: false }).order("id").range(start, end)),
      supabase.from("cash_balance_snapshots").select("balance_date,balance,source_key").lte("balance_date",limaDate()).order("balance_date",{ascending:false}).order("source_key",{ascending:false}).limit(1).maybeSingle(),
    ]);
    if (r.error || cash.error || currentCash.error || currentBalance.error) setError(r.error?.message || cash.error?.message || currentCash.error?.message || currentBalance.error?.message || "No se pudo cargar caja.");
    else { setRows((r.data || []) as unknown as Expense[]); setCashRows((cash.data || []) as CashMovement[]); setCurrentCashRows((currentCash.data || []) as CashMovement[]); setCurrentCashOpening(currentBalance.data as {balance_date:string;balance:number;source_key:string}|null); }
    setLoading(false);
  }, [period.start,period.end]);
  useEffect(() => {
    void load();
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel("expenses-management-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "cash_movements" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "cash_balance_snapshots" }, () => void load())
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [load]);
  async function review(id: string, status: string) {
    if (!supabase) return;
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    let reviewNote: string | null = null;
    if (status === "Aprobado" && !window.confirm(`¿Aprobar el gasto de S/ ${Number(row.amount).toFixed(2)} por ${row.concept}?`)) return;
    if (status === "Rechazado") {
      reviewNote = window.prompt("Indica el motivo del rechazo:")?.trim() || null;
      if (!reviewNote) return;
    }
    setReviewingId(id); setError(""); setMessage("");
    const { data } = await supabase.auth.getUser();
    const reviewData: Record<string, string | null | undefined> = {
      status,
      reviewed_by: data.user?.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (reviewNote) reviewData.notes = reviewNote;
    const r = await supabase
      .from("expenses")
      .update(reviewData)
      .eq("id", id)
      .select("status")
      .maybeSingle();
    if (r.error || r.data?.status !== status) setError(r.error?.message || "No se confirmó la revisión del gasto.");
    else {
      setMessage(`Gasto ${status.toLowerCase()}.`);
      refreshAlertRecords();
      await load();
    }
    setReviewingId("");
  }
  async function openReceipt(path: string) {
    if (!supabase) return;
    const receiptWindow = window.open("", "_blank");
    if (!receiptWindow) {
      setError("El navegador bloqueó la ventana del comprobante. Habilita las ventanas emergentes para DCS.");
      return;
    }
    receiptWindow.document.title = "Cargando comprobante…";
    const { data, error: signError } = await supabase.storage
      .from("expense-receipts")
      .createSignedUrl(path, 60);
    if (signError) { receiptWindow.close(); setError(`No se pudo abrir el comprobante: ${signError.message}`); }
    else { receiptWindow.opener = null; receiptWindow.location.href = data.signedUrl; }
  }
  async function downloadWeeklyFolder() {
    if (!supabase || downloading) return;
    setDownloading(true);
    setError("");
    try {
      const JSZip = (await import("jszip")).default,
        zip = new JSZip();
      const receipts = weekly.filter((row) => Boolean(row.receipt_url));
      const csv = ["Fecha,Cliente,Unidad,Categoria,Concepto,Importe,Estado,Archivo"];
      for (const row of receipts) {
        const unit = (row.vehicles?.plate || "SIN-UNIDAD").replace(
          /[^a-z0-9-]/gi,
          "_",
        );
        const category = row.category.replace(/[^a-z0-9áéíóúñ-]/gi, "_");
        const extension = row.receipt_url!.split(".").pop() || "jpg";
        const filename = `${row.expense_date}_${row.id.slice(0, 8)}.${extension}`;
        const { data, error: signError } = await supabase.storage
          .from("expense-receipts")
          .createSignedUrl(row.receipt_url!, 300);
        if (signError) throw signError;
        const response = await fetch(data.signedUrl);
        if (!response.ok) throw new Error(`No se pudo descargar ${filename}`);
        zip.file(`${unit}/${category}/${filename}`, await response.blob());
        const values = [
          row.expense_date,
          row.clients?.name || "Sin cliente",
          row.vehicles
            ? `${row.vehicles.name} ${row.vehicles.plate}`
            : "Sin unidad",
          row.category,
          row.concept,
          Number(row.amount).toFixed(2),
          row.status,
          `${unit}/${category}/${filename}`,
        ];
        csv.push(
          values
            .map((value) => `"${String(value).replaceAll('"', '""')}"`)
            .join(","),
        );
      }
      zip.file("resumen_gastos.csv", "\uFEFF" + csv.join("\n"));
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `DCS_comprobantes_semana_${weekStart.toISOString().slice(0, 10)}.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(
        `Carpeta semanal generada con ${receipts.length} comprobantes.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo generar la carpeta semanal.",
      );
    } finally {
      setDownloading(false);
    }
  }
  const total = rows
    .filter((r) => r.status !== "Rechazado")
    .reduce((n, r) => n + Number(r.amount), 0);
  const { income: sheetIncome, expense: sheetExpense } = summarizeCash(cashRows);
  const currentBalance = currentCashBalance(currentCashRows, currentCashOpening);
  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekly = rows.filter(
    (r) =>
      new Date(`${r.expense_date}T12:00:00`) >= weekStart &&
      r.status !== "Rechazado",
  );
  const validExpenses = rows.filter(row => row.status !== "Rechazado");
  const unitLabel = (row: Expense) => row.vehicles ? row.vehicles.name + " · " + row.vehicles.plate : "Sin unidad";
  const byVehicle = sumExpenses(validExpenses, unitLabel);
  const byCategory = sumExpenses(validExpenses, row => row.category);
  const weeks = [...new Set(validExpenses.map(row => expenseWeek(row.expense_date)))].sort().reverse();
  const selectedWeek = weeks.includes(week) ? week : weeks[0];
  const previousWeek = selectedWeek ? expenseWeek(selectedWeek, 1) : "";
  const selectedExpenses = validExpenses.filter(row => expenseWeek(row.expense_date) === selectedWeek);
  const previousExpenses = validExpenses.filter(row => expenseWeek(row.expense_date) === previousWeek);
  const selectedByUnit = new Map(sumExpenses(selectedExpenses, unitLabel));
  const previousByUnit = new Map(sumExpenses(previousExpenses, unitLabel));
  const comparedUnits = [...new Set([...selectedByUnit.keys(), ...previousByUnit.keys()])];
  const weeklyTotal = selectedExpenses.reduce((sum, row) => sum + Number(row.amount), 0);
  const chartMax = Math.max(1, ...byCategory.map(([, amount]) => amount));
  const pendingExpenses = rows.filter(row => row.status === "Pendiente");
  const visibleExpenses = pendingOnly && !alert?.id ? pendingExpenses : rows;
  const periodLabel = month === "all" ? String(year) : new Date(year, Number(month) - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  return (
    <main className="content admin-cash">
      <section className="welcome"><h2>Caja y gastos</h2></section>
      <Notice error={error} message={message} />
      <section className="panel admin-cash-summary" aria-label="Resumen de caja">
        <label>Periodo de caja
          <select value={month} onChange={event => setMonth(event.target.value)}>
            <option value="all">Todo el año {year}</option>
            {monthOptions.map(value => <option value={value} key={value}>{new Date(year, Number(value) - 1, 1).toLocaleDateString("es-PE", { month: "long", year: "numeric" })}</option>)}
          </select>
        </label>
        <div className="admin-cash-totals">
          <div><span>Saldo actual de caja</span><strong>{loading ? "…" : `S/ ${currentBalance.toLocaleString("es-PE", { minimumFractionDigits: 2 })}`}</strong><small>{currentCashOpening ? `Último cierre: ${currentCashOpening.balance_date}` : "Entradas menos salidas acumuladas"}</small></div>
          <div><span>Gastos pendientes</span><strong>{loading ? "…" : pendingExpenses.length}</strong><small>{periodLabel}</small></div>
        </div>
        <details className="admin-disclosure">
          <summary>Totales del período <small>{periodLabel}</small></summary>
          <dl className="admin-cash-period-totals">
            <div><dt>Entradas sincronizadas</dt><dd>S/ {sheetIncome.toFixed(2)}</dd></div>
            <div><dt>Salidas sincronizadas</dt><dd>S/ {sheetExpense.toFixed(2)}</dd></div>
            <div><dt>Gastos registrados en la app</dt><dd>S/ {total.toFixed(2)}</dd></div>
          </dl>
        </details>
      </section>
      <section className="admin-cash-receipts">
        <div className="panel-title">
          <h3>Comprobantes del período</h3>
          {!alert?.id && <button type="button" className="admin-outline" aria-pressed={pendingOnly} onClick={() => setPendingOnly(value => !value)}>
            {pendingOnly ? "Ver todos" : "Solo pendientes"}
          </button>}
        </div>
      <DataTable loading={loading} empty="No hay gastos enviados desde la app.">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Cliente</th>
            <th>Categoría</th>
            <th>Concepto</th>
            <th>Unidad</th>
            <th>Importe</th>
            <th>Comprobante</th>
            <th>Revisión</th>
          </tr>
        </thead>
        <tbody>
          {!visibleExpenses.length && <tr><td colSpan={8}>{pendingOnly && !alert?.id
            ? "No hay gastos pendientes en este período."
            : "No hay gastos enviados desde la app."}</td></tr>}
          {visibleExpenses.map((r) => (
            <tr key={r.id} id={"alert-record-" + r.id} tabIndex={alert?.id === r.id ? -1 : undefined} className={alert?.id === r.id ? "alert-record-highlight" : undefined}>
              <td>{r.expense_date}</td>
              <td>{r.clients?.name || "—"}</td>
              <td>{r.category}</td>
              <td>{r.concept}</td>
              <td>
                {r.vehicles ? `${r.vehicles.name} · ${r.vehicles.plate}` : "—"}
              </td>
              <td>S/ {Number(r.amount).toFixed(2)}</td>
              <td>
                {r.receipt_url ? (
                  <button
                    className="receipt-link"
                    onClick={() => void openReceipt(r.receipt_url!)}
                  >
                    Ver foto
                  </button>
                ) : (
                  "—"
                )}
              </td>
              <td>
                {r.status === "Pendiente" ? (
                  <div className="row-actions">
                    <button disabled={reviewingId === r.id} onClick={() => void review(r.id, "Aprobado")}>
                      {reviewingId === r.id ? "Guardando…" : "Aprobar"}
                    </button>
                    <button
                      className="reject"
                      disabled={reviewingId === r.id}
                      onClick={() => void review(r.id, "Rechazado")}
                    >
                      Rechazar
                    </button>
                  </div>
                ) : (
                  <b className="table-status">{r.status}</b>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
        <button
          className="admin-outline"
          disabled={downloading || weekly.length === 0}
          onClick={() => void downloadWeeklyFolder()}
        >
          {downloading ? (
            <SpinnerGap className="spin" size={19} />
          ) : (
            <DownloadSimple size={19} />
          )}{" "}
          {downloading ? "Preparando ZIP…" : "Descargar carpeta semanal"}
        </button>
      </section>
      <details className="panel admin-disclosure"><summary>Movimientos de Google Sheets <small>Solo lectura</small></summary><div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Concepto</th><th>Importe</th></tr></thead><tbody>{cashRows.slice(0,150).map(row=><tr key={row.id}><td>{row.movement_date}</td><td><b className={`status ${row.movement_type==="Ingreso"?"green-status":"amber-status"}`}>{row.movement_type}</b></td><td>{row.concept}</td><td>S/ {Number(row.amount).toFixed(2)}</td></tr>)}</tbody></table></div></details>
      {loading ? <p>Cargando gastos operativos…</p> : <>
      <details className="panel admin-disclosure"><summary>Gastos por unidad y categoría</summary><section className="expense-charts">
        <article className="panel"><div className="panel-title"><h3>Gasto por unidad</h3></div>
          {byVehicle.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Unidad</th><th>Importe del período</th></tr></thead><tbody>{byVehicle.map(([unit, amount]) => <tr key={unit}><td>{unit}</td><td>S/ {amount.toFixed(2)}</td></tr>)}</tbody></table></div> : <p>Sin gastos operativos en el período seleccionado.</p>}
        </article>
        <article className="panel"><div className="panel-title"><h3>Gasto por categoría</h3></div>
          {byCategory.length ? <div className="expense-bars category-bars">{byCategory.map(([label, amount]) => <div key={label}><span>{label}</span><i><b style={{width: (amount / chartMax) * 100 + "%"}} /></i><strong>S/ {amount.toFixed(2)}</strong></div>)}</div> : <p>Sin categorías registradas en el período.</p>}
        </article>
      </section></details>
      <details className="panel weekly-expense-panel admin-disclosure"><summary>Comparativo semanal por unidad</summary>
        {selectedWeek ? <><label>Semana del <select value={selectedWeek} onChange={event => setWeek(event.target.value)}>{weeks.map(value => <option key={value} value={value}>{payDateLabel(value)}</option>)}</select></label>
          <p className="report-description">Gasto de la semana del {payDateLabel(selectedWeek)} en {periodLabel}: S/ {weeklyTotal.toFixed(2)}</p>
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Unidad</th><th>Semana del {payDateLabel(previousWeek)}</th><th>Semana del {payDateLabel(selectedWeek)}</th></tr></thead><tbody>
            {comparedUnits.map(unit => <tr key={unit}><td>{unit}</td><td>{previousWeek < expenseWeek(period.start) ? "—" : "S/ " + (previousByUnit.get(unit) || 0).toFixed(2)}</td><td>S/ {(selectedByUnit.get(unit) || 0).toFixed(2)}</td></tr>)}
          </tbody></table></div>
        </> : <p>Sin semanas con gastos en el período seleccionado.</p>}
      </details></>}
    </main>
  );
}

export function FleetManagement() {
  const [rows, setRows] = useState<Vehicle[]>([]),
    [loading, setLoading] = useState(true),
    [show, setShow] = useState(false),
    [saving, setSaving] = useState(false),
    [updatingId, setUpdatingId] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [form, setForm] = useState({
    name: "",
    plate: "",
    fuel_type: "Gasolina",
    current_km: "0",
    status: "Disponible",
  });
  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const r = await supabase
      .from("vehicles")
      .select("id,name,plate,fuel_type,current_km,status,active")
      .order("name");
    if (r.error) setError(r.error.message);
    else setRows((r.data || []) as Vehicle[]);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
    if (!supabase) return;
    const client = supabase;
    const channel = client.channel("fleet-management-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () => void load())
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [load]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setError(""); setMessage("");
    const compactPlate = form.plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const odometer = Number(form.current_km);
    if (compactPlate.length !== 6) {
      setError("La placa debe contener 6 letras o números, por ejemplo AWX-880.");
      setSaving(false);
      return;
    }
    if (!Number.isFinite(odometer) || odometer < 0) {
      setError("Ingresa un kilometraje válido.");
      setSaving(false);
      return;
    }
    const normalizedPlate = `${compactPlate.slice(0,3)}-${compactPlate.slice(3)}`;
    const r = await supabase
      .from("vehicles")
      .insert({
        ...form,
        name: form.name.trim(),
        current_km: odometer,
        plate: normalizedPlate,
      });
    if (r.error) setError(r.error.code === "23505" ? "Ya existe una unidad con esa placa." : r.error.message);
    else {
      setMessage("Unidad registrada.");
      setShow(false);
      setForm({name:"",plate:"",fuel_type:"Gasolina",current_km:"0",status:"Disponible"});
      await load();
    }
    setSaving(false);
  }
  async function change(id: string, status: string) {
    if (!supabase) return;
    const vehicle = rows.find((item) => item.id === id);
    if (!vehicle || vehicle.status === status) return;
    if ((status === "Mantenimiento" || status === "Inactivo") && !window.confirm(`¿Cambiar ${vehicle.name} · ${vehicle.plate} a ${status}? No estará disponible para nuevas asignaciones.`)) return;
    setUpdatingId(id); setError(""); setMessage("");
    const r = await supabase
      .from("vehicles")
      .update({ status, active: status !== "Inactivo" && status !== "Mantenimiento", updated_at: new Date().toISOString() })
      .eq("id", id);
    if (r.error) setError(r.error.message);
    else {
      setMessage(`Estado de la unidad actualizado a ${status}.`);
      await load();
    }
    setUpdatingId("");
  }
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">CONTROL DE FLOTA</span>
          <h2>Vehículos</h2>
          <p>Kilometraje y disponibilidad de las unidades.</p>
        </div>
        <button className="primary" onClick={() => { setShow(!show); setError(""); setMessage(""); }}>
          <Plus size={19} />
          {show ? "Cerrar formulario" : "Nueva unidad"}
        </button>
      </section>
      <Notice error={error} message={message} />
      {show && (
        <form className="service-form panel" onSubmit={save}>
          <div className="form-grid">
            <label>
              Nombre
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Placa
              <input
                required
                maxLength={7}
                placeholder="AWX-880"
                value={form.plate}
                onChange={(e) => setForm({ ...form, plate: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })}
              />
            </label>
            <label>
              Combustible
              <select
                value={form.fuel_type}
                onChange={(e) =>
                  setForm({ ...form, fuel_type: e.target.value })
                }
              >
                <option>Gasolina</option>
                <option>GLP</option>
                <option>Diésel</option>
                <option>Eléctrico</option>
                <option>Mixto</option>
              </select>
            </label>
            <label>
              Kilometraje
              <input
                type="number"
                min="0"
                required
                value={form.current_km}
                onChange={(e) =>
                  setForm({ ...form, current_km: e.target.value })
                }
              />
            </label>
          </div>
          <div className="form-actions">
            <button type="button" onClick={() => setShow(false)}>
              Cancelar
            </button>
            <button className="primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar unidad"}
            </button>
          </div>
        </form>
      )}
      <section className="fleet-grid">
        {loading ? (
          <div className="empty-state">
            <SpinnerGap className="spin" size={28} />
          </div>
        ) : (
          rows.map((v) => (
            <article className="panel fleet-item" key={v.id}>
              <i>
                <Car size={30} />
              </i>
              <div>
                <strong>
                  {v.name} · {v.plate}
                </strong>
                <span>
                  {Number(v.current_km).toLocaleString("es-PE")} km ·{" "}
                  {v.fuel_type}
                </span>
              </div>
              <select
                disabled={updatingId === v.id}
                value={v.status}
                onChange={(e) => void change(v.id, e.target.value)}
              >
                <option>Disponible</option>
                <option>En ruta</option>
                <option>Mantenimiento</option>
                <option>Inactivo</option>
              </select>
            </article>
          ))
        )}
      </section>
    </main>
  );
}

export function ClientsManagement() {
  const [rows, setRows] = useState<
      Array<
        Client & {
          legal_name: string | null;
          ruc: string | null;
          contact_name: string | null;
          phone: string | null;
          email: string | null;
          active: boolean;
        }
      >
    >([]),
    [loading, setLoading] = useState(true),
    [show, setShow] = useState(false),
    [saving, setSaving] = useState(false),
    [updatingId, setUpdatingId] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [form, setForm] = useState({
    name: "",
    legal_name: "",
    ruc: "",
    contact_name: "",
    phone: "",
    email: "",
  });
  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const r = await supabase
      .from("clients")
      .select("id,name,legal_name,ruc,contact_name,phone,email,active")
      .order("name");
    if (r.error) setError(r.error.message);
    else setRows(r.data || []);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setError("");
    setMessage("");
    const ruc = form.ruc.replace(/\D/g, "");
    if (ruc && ruc.length !== 11) {
      setError("El RUC debe contener exactamente 11 dígitos.");
      setSaving(false);
      return;
    }
    const r = await supabase
      .from("clients")
      .insert({
        name: form.name.trim(),
        legal_name: form.legal_name.trim() || null,
        ruc: ruc || null,
        contact_name: form.contact_name.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim().toLowerCase() || null,
      });
    if (r.error) setError(r.error.code === "23505" ? "Ya existe un cliente con ese nombre o RUC." : r.error.message);
    else {
      setMessage("Cliente registrado.");
      setShow(false);
      setForm({
        name: "",
        legal_name: "",
        ruc: "",
        contact_name: "",
        phone: "",
        email: "",
      });
      await load();
    }
    setSaving(false);
  }
  async function toggle(client: (typeof rows)[number]) {
    if (!supabase) return;
    if (client.active && !window.confirm(`¿Desactivar a ${client.name}? Ya no aparecerá al programar nuevos servicios.`)) return;
    setUpdatingId(client.id); setError(""); setMessage("");
    const r = await supabase
      .from("clients")
      .update({ active: !client.active, updated_at: new Date().toISOString() })
      .eq("id", client.id);
    if (r.error) setError(r.error.message);
    else {
      setMessage(client.active ? "Cliente desactivado." : "Cliente activado nuevamente.");
      await load();
    }
    setUpdatingId("");
  }
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">CARTERA COMERCIAL</span>
          <h2>Clientes</h2>
          <p>
            Datos fiscales y contactos utilizados en servicios y facturación.
          </p>
        </div>
        <button className="primary" onClick={() => { setShow(!show); setError(""); setMessage(""); }}>
          <Plus size={19} />
          {show ? "Cerrar formulario" : "Nuevo cliente"}
        </button>
      </section>
      <Notice error={error} message={message} />
      {show && (
        <form className="service-form panel" onSubmit={save}>
          <div className="form-grid">
            <label>
              Nombre comercial
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Razón social
              <input
                value={form.legal_name}
                onChange={(e) =>
                  setForm({ ...form, legal_name: e.target.value })
                }
              />
            </label>
            <label>
              RUC
              <input
                inputMode="numeric"
                maxLength={11}
                pattern="[0-9]{11}"
                title="Ingresa los 11 dígitos del RUC"
                value={form.ruc}
                onChange={(e) => setForm({ ...form, ruc: e.target.value.replace(/\D/g, "") })}
              />
            </label>
            <label>
              Contacto
              <input
                value={form.contact_name}
                onChange={(e) =>
                  setForm({ ...form, contact_name: e.target.value })
                }
              />
            </label>
            <label>
              Teléfono
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
          </div>
          <div className="form-actions">
            <button type="button" onClick={() => setShow(false)}>
              Cancelar
            </button>
            <button className="primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar cliente"}
            </button>
          </div>
        </form>
      )}
      <DataTable loading={loading} empty="No hay clientes.">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Razón social</th>
            <th>RUC</th>
            <th>Contacto</th>
            <th>Teléfono</th>
            <th>Email</th>
            <th>Acceso</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>
                <strong>{c.name}</strong>
              </td>
              <td>{c.legal_name || "—"}</td>
              <td>{c.ruc || "—"}</td>
              <td>{c.contact_name || "—"}</td>
              <td>{c.phone || "—"}</td>
              <td>{c.email || "—"}</td>
              <td>
                <button
                  className={c.active ? "toggle-active" : "toggle-inactive"}
                  disabled={updatingId === c.id}
                  onClick={() => void toggle(c)}
                >
                  {updatingId === c.id ? "Guardando…" : c.active ? "Activo" : "Inactivo"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </main>
  );
}
