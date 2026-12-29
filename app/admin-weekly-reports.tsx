"use client";

import { ArrowsClockwise, Car, CurrencyDollar, Gauge, PencilSimple, Receipt, SpinnerGap, WarningCircle } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { splitServiceClients, summarizeMileage } from "../lib/operational-reports";
import { useReportingYear, yearRange } from "./reporting-year";

type InvoiceRow={invoice_number:string|null;issue_date:string|null;amount_without_tax:number;amount_with_tax:number;paid_amount:number;status:string;clients:{name:string}|null};
type ExpenseRow={expense_date:string;category:string;amount:number};
type ServiceRow={service_date:string;status:string;source_plate?:string|null;km_start:number|null;km_end:number|null;clients:{name:string}|null;vehicles:{name:string;plate:string}|null};
const money=(value:number)=>`S/ ${value.toLocaleString("es-PE",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const mondayOf=(date:string)=>{const value=new Date(`${date}T12:00:00`),day=(value.getDay()+6)%7;value.setDate(value.getDate()-day);return value.toISOString().slice(0,10)};
const weekLabel=(start:string)=>{const from=new Date(`${start}T12:00:00`),to=new Date(from);to.setDate(from.getDate()+6);return `${from.toLocaleDateString("es-PE",{day:"2-digit",month:"short"})} – ${to.toLocaleDateString("es-PE",{day:"2-digit",month:"short",year:"numeric"})}`};
const monthLabel=(month:string)=>new Date(`${month}-01T12:00:00`).toLocaleDateString("es-PE",{month:"long",year:"numeric"});
const monthsForYear=(year:number)=>Array.from({length:12},(_,index)=>`${year}-${String(index+1).padStart(2,"0")}`);

export function AdminWeeklyReports({ month }: { month: string }){
  const {year}=useReportingYear(),range=yearRange(year);
  const [invoices,setInvoices]=useState<InvoiceRow[]>([]),[expenses,setExpenses]=useState<ExpenseRow[]>([]),[services,setServices]=useState<ServiceRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError("");const [i,e,s]=await Promise.all([
    supabase.from("invoices").select("invoice_number,issue_date,amount_without_tax,amount_with_tax,paid_amount,status,clients(name)").gte("issue_date",range.start).lte("issue_date",range.end).order("issue_date",{ascending:false}).limit(5000),
    supabase.from("expenses").select("expense_date,category,amount").gte("expense_date",range.start).lte("expense_date",range.end).order("expense_date",{ascending:false}).limit(5000),
    supabase.from("services").select("service_date,status,km_start,km_end,source_plate,clients(name),vehicles(name,plate)").gte("service_date",range.start).lte("service_date",range.end).order("service_date",{ascending:false}).limit(5000),
  ]);if(i.error||e.error||s.error)setError(i.error?.message||e.error?.message||s.error?.message||"No se pudieron cargar los reportes.");else{setInvoices((i.data||[]) as unknown as InvoiceRow[]);setExpenses((e.data||[]) as ExpenseRow[]);setServices((s.data||[]) as unknown as ServiceRow[])}setLoading(false)},[range.start,range.end]);
  useEffect(()=>{void load()},[load]);
  const report=useMemo(()=>{const invoiceMap=new Map<string,{withoutTax:number;withTax:number;paid:number;count:number}>(),expenseMap=new Map<string,{amount:number;count:number}>();invoices.filter(row=>row.issue_date?.startsWith(month)).forEach(row=>{const name=row.clients?.name||"Sin cliente",current=invoiceMap.get(name)||{withoutTax:0,withTax:0,paid:0,count:0};current.withoutTax+=Number(row.amount_without_tax)||0;current.withTax+=Number(row.amount_with_tax)||0;current.paid+=Number(row.paid_amount)||0;current.count++;invoiceMap.set(name,current)});expenses.filter(row=>row.expense_date.startsWith(month)).forEach(row=>{const current=expenseMap.get(row.category)||{amount:0,count:0};current.amount+=Number(row.amount)||0;current.count++;expenseMap.set(row.category,current)});return{invoices:[...invoiceMap.entries()].sort((a,b)=>b[1].withTax-a[1].withTax),expenses:[...expenseMap.entries()].sort((a,b)=>b[1].amount-a[1].amount)}},[invoices,expenses,month]);
  const billed=report.invoices.reduce((sum,[,value])=>sum+value.withTax,0),spent=report.expenses.reduce((sum,[,value])=>sum+value.amount,0);
  const mileage = useMemo(() => summarizeMileage(services.filter(row => row.service_date.startsWith(month))), [services, month]);
  const missingMileage = mileage.units.reduce((sum, unit) => sum + unit.missing, 0);
  return (
    <section className="admin-monthly-finance">
      {error && <div className="module-error"><WarningCircle size={20} />{error}</div>}
      {loading ? <p className="worker-empty" role="status"><SpinnerGap className="spin" size={20} />Cargando reportes…</p> : !error && <>
        <div className="admin-monthly-metrics">
          <article className="panel"><span>Facturado con IGV</span><strong>{money(billed)}</strong></article>
          <article className="panel"><span>Egresos</span><strong>{money(spent)}</strong></article>
          <article className="panel admin-monthly-km">
            <span>Kilómetros recorridos</span>
            <strong>{mileage.recorded ? formatKm(mileage.totalKm) : "Sin lecturas"}</strong>
            {missingMileage > 0 && <small>{missingMileage} {missingMileage === 1 ? "registro incompleto" : "registros incompletos"}</small>}
          </article>
        </div>
        <section className="weekly-report-grid">
          <article className="panel data-panel admin-invoices-by-client">
            <div className="panel-title"><h3>Facturación por cliente</h3><Receipt size={21} /></div>
            {report.invoices.length > 0 ? <>
              <div className="table-scroll admin-invoice-table">
                <table className="data-table">
                  <thead><tr><th>Cliente</th><th>Facturas</th><th>Sin IGV</th><th>Con IGV</th><th>Cobrado</th></tr></thead>
                  <tbody>{report.invoices.map(([name, value]) => (
                    <tr key={name}><td><strong>{name}</strong></td><td>{value.count}</td><td>{money(value.withoutTax)}</td><td>{money(value.withTax)}</td><td>{money(value.paid)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="admin-invoice-list">
                {report.invoices.map(([name, value]) => (
                  <details key={name} className="admin-disclosure">
                    <summary><span>{name}</span><b>{money(value.withTax)}</b></summary>
                    <dl className="admin-cash-period-totals">
                      <div><dt>Facturas</dt><dd>{value.count}</dd></div>
                      <div><dt>Sin IGV</dt><dd>{money(value.withoutTax)}</dd></div>
                      <div><dt>Cobrado</dt><dd>{money(value.paid)}</dd></div>
                    </dl>
                  </details>
                ))}
              </div>
            </> : <p className="worker-empty">Sin facturas en este mes.</p>}
          </article>
          {mileage.units.length > 0 && <MonthlyMileage mileage={mileage} />}
        </section>
      </>}
      <button type="button" className="admin-outline admin-report-refresh" disabled={loading} onClick={() => void load()}>
        <ArrowsClockwise size={17} className={loading ? "spin" : undefined} /> {loading ? "Actualizando…" : "Actualizar cifras"}
      </button>
    </section>
  );
}

const formatKm = (km: number) => km.toLocaleString("es-PE", { maximumFractionDigits: 2 }) + " km";
const mileageColors = ["#126f7b", "#c17c37", "#375fa0", "#ac5575", "#6a7c36", "#815f95"];

function MonthlyMileage({ mileage }: { mileage: ReturnType<typeof summarizeMileage> }) {
  let offset = 0;
  const shares = mileage.clients.map(([client, km], index) => {
    const from = offset;
    const percent = km / mileage.totalKm * 100;
    offset += percent;
    return { client, km, percent, color: mileageColors[index % mileageColors.length], from, to: offset };
  });
  return <article className="panel data-panel monthly-mileage">
    <div className="panel-title"><h3>Kilómetros recorridos por unidad</h3><Car size={24} /></div>
    {mileage.units.length > 0 ? <div className="table-scroll"><table className="data-table">
      <thead><tr><th>Unidad</th><th>Kilómetros</th><th>Lecturas válidas</th><th>Registros incompletos</th></tr></thead>
      <tbody>{mileage.units.map(unit => <tr key={unit.label}><td>{unit.label}</td><td>{unit.trips ? formatKm(unit.km) : "Sin lecturas"}</td><td>{unit.trips}</td><td>{unit.missing}</td></tr>)}</tbody>
    </table></div> : <p className="report-description">Sin servicios registrados en el mes seleccionado.</p>}
    {shares.length > 0 && <>
      <h4>Distribución por cliente principal</h4>
      <div className="mileage-distribution">
      <div className="mileage-pie" aria-hidden="true" style={{ background: "conic-gradient(" + shares.map(item => item.color + " " + item.from + "% " + item.to + "%").join(", ") + ")" }} />
      <ul>{shares.map(item => <li key={item.client}><i aria-hidden="true" style={{ backgroundColor: item.color }} /><span>{item.client}</span><strong>{item.percent.toFixed(1)}% · {formatKm(item.km)}</strong></li>)}</ul>
      </div>
    </>}
  </article>;
}

export function AdminWeeklyOperations({ month }: { month: string }){
  const {year}=useReportingYear(),range=yearRange(year);
  const [services,setServices]=useState<ServiceRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{if(!supabase)return;setLoading(true);void supabase.from("services").select("service_date,status,km_start,km_end,clients(name),vehicles(name,plate)").gte("service_date",range.start).lte("service_date",range.end).order("service_date",{ascending:false}).limit(5000).then(({ data, error }) => { setError(error?.message || ""); setServices((data || []) as unknown as ServiceRow[]); setLoading(false); })},[range.start,range.end]);
  const monthServices=services.filter(row=>row.service_date.startsWith(month));
  const clients=useMemo(()=>{const map=new Map<string,{services:number;days:Set<string>;administrative:boolean}>();monthServices.forEach(row=>{const name=row.clients?.name||"Sin cliente",current=map.get(name)||{services:0,days:new Set<string>(),administrative:/administrativo/i.test(name)};current.services++;current.days.add(row.service_date);map.set(name,current)});return[...map.entries()].sort((a,b)=>b[1].days.size-a[1].days.size)},[monthServices]);
  return <section className="weekly-operations-section">{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}{loading?<section className="panel empty-state"><SpinnerGap className="spin" size={28}/></section>:<section><article className="panel data-panel"><div className="panel-title"><div><span>SERVICIOS DEL MES</span><h3>{monthServices.length} servicios · {new Set(monthServices.map(row=>row.service_date)).size} días con actividad</h3></div><Car size={24}/></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Cliente / actividad</th><th>Servicios</th><th>Días de salida</th><th>Fechas</th></tr></thead><tbody>{clients.length?clients.map(([name,value])=><tr key={name}><td><strong>{name}</strong>{value.administrative&&<b className="status amber-status">Administrativo</b>}</td><td>{value.services}</td><td>{value.days.size}</td><td>{[...value.days].sort().join(", ")}</td></tr>):<tr><td colSpan={4}>Sin servicios este mes.</td></tr>}</tbody></table></div></article></section>}</section>
}

export function WorkerWeeklyServiceSummary(){
  const [services,setServices]=useState<ServiceRow[]>([]),[week,setWeek]=useState(""),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{if(!supabase)return;void supabase.from("services").select("service_date,status,km_start,km_end,clients(name),vehicles(name,plate)").order("service_date",{ascending:false}).limit(500).then(result=>{if(result.error)setError(result.error.message);else setServices((result.data||[]) as unknown as ServiceRow[]);setLoading(false)})},[]);
  const weeks=useMemo(()=>{const currentWeek=mondayOf(new Date().toISOString().slice(0,10));return [...new Set(services.map(row=>mondayOf(row.service_date)))].filter(value=>value<=currentWeek).sort((a,b)=>b.localeCompare(a))},[services]);
  useEffect(()=>{if(weeks.length&&!weeks.includes(week))setWeek(weeks[0])},[weeks,week]);
  const current=services.filter(row=>mondayOf(row.service_date)===week),clients=useMemo(()=>{const map=new Map<string,{services:number;days:Set<string>;administrative:boolean}>();current.forEach(row=>{const name=row.clients?.name||"Sin cliente",value=map.get(name)||{services:0,days:new Set<string>(),administrative:/administrativo/i.test(name)};value.services++;value.days.add(row.service_date);map.set(name,value)});return[...map.entries()]},[current]);
  return <section className="panel data-panel worker-service-summary"><div className="panel-title"><div><span>MI RESUMEN SEMANAL</span><h3>Clientes y días con servicios</h3></div>{weeks.length>0&&<select value={week} onChange={event=>setWeek(event.target.value)}>{weeks.map(value=><option value={value} key={value}>{weekLabel(value)}</option>)}</select>}</div>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}{loading?<div className="empty-state"><SpinnerGap className="spin" size={28}/></div>:<div className="table-scroll"><table className="data-table"><thead><tr><th>Cliente / actividad</th><th>Servicios</th><th>Días</th><th>Fechas</th></tr></thead><tbody>{clients.length?clients.map(([name,value])=><tr key={name}><td><strong>{name}</strong>{value.administrative&&<b className="status amber-status">Administrativo</b>}</td><td>{value.services}</td><td>{value.days.size}</td><td>{[...value.days].sort().join(", ")}</td></tr>):<tr><td colSpan={4}>No tienes servicios asignados esta semana.</td></tr>}</tbody></table></div>}</section>
}

type DailyServiceRow={service_date:string;scheduled_start:string|null;scheduled_end:string|null;km_start:number|null;km_end:number|null;clients:{name:string}|null};
const durationMinutes=(start:string|null,end:string|null)=>{if(!start||!end)return null;const parse=(value:string)=>{const [h,m]=value.split(":").map(Number);return h*60+m},from=parse(start),to=parse(end);return to>=from?to-from:to+1440-from};

function DailyClientMetrics({administrator}:{administrator:boolean}){
  const {year}=useReportingYear(),range=yearRange(year);
  const [rows,setRows]=useState<DailyServiceRow[]>([]),[month,setMonth]=useState(`${year}-${String(new Date().getMonth()+1).padStart(2,"0")}`),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{if(!supabase)return;let query=supabase.from("services").select("service_date,scheduled_start,scheduled_end,km_start,km_end,clients(name)").order("service_date",{ascending:false}).limit(1000);if(administrator)query=query.gte("service_date",range.start).lte("service_date",range.end);void query.then(result=>{if(result.error)setError(result.error.message);else setRows((result.data||[]) as unknown as DailyServiceRow[]);setLoading(false)})},[administrator,range.start,range.end]);
  const months=useMemo(()=>monthsForYear(year),[year]);
  useEffect(()=>{if(!months.includes(month))setMonth(months[months.length-1])},[months,month]);
  const daily=useMemo(()=>{const map=new Map<string,{date:string;client:string;services:number;km:number;minutes:number;missingKm:number;missingHours:number}>();rows.filter(row=>row.service_date.startsWith(month)).forEach(row=>{const client=row.clients?.name||"Sin cliente",key=`${row.service_date}:${client}`,current=map.get(key)||{date:row.service_date,client,services:0,km:0,minutes:0,missingKm:0,missingHours:0},start=Number(row.km_start),end=Number(row.km_end),duration=durationMinutes(row.scheduled_start,row.scheduled_end);current.services++;if(row.km_start!=null&&row.km_end!=null&&Number.isFinite(start)&&Number.isFinite(end)&&end>=start)current.km+=end-start;else current.missingKm++;if(duration==null)current.missingHours++;else current.minutes+=duration;map.set(key,current)});return[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.client.localeCompare(b.client))},[rows,month]);
  const totalKm=daily.reduce((sum,row)=>sum+row.km,0),totalMinutes=daily.reduce((sum,row)=>sum+row.minutes,0);
  return <section className="panel data-panel daily-client-metrics"><div className="panel-title"><div><span>{administrator?"CONTROL DIARIO":"MI DETALLE DIARIO"}</span><h3>KM y duración programada por cliente</h3></div>{months.length>0&&<select aria-label="Mes del reporte" value={month} onChange={event=>setMonth(event.target.value)}>{months.map(value=><option value={value} key={value}>{monthLabel(value)}</option>)}</select>}</div>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}{loading?<div className="empty-state"><SpinnerGap className="spin" size={28}/></div>:<><div className="report-summary"><div><span>KM del mes</span><strong>{totalKm.toLocaleString("es-PE",{maximumFractionDigits:2})} km</strong></div><div><span>Duración programada</span><strong>{Math.floor(totalMinutes/60)}h {totalMinutes%60}m</strong></div><div><span>Días con actividad</span><strong>{new Set(daily.map(row=>row.date)).size}</strong></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Cliente / actividad</th><th>Servicios</th><th>KM</th><th>Horas</th><th>Datos faltantes</th></tr></thead><tbody>{daily.length?daily.map(row=><tr key={`${row.date}-${row.client}`}><td>{row.date}</td><td><strong>{row.client}</strong>{/administrativo/i.test(row.client)&&<b className="status amber-status">Administrativo</b>}</td><td>{row.services}</td><td>{row.km.toLocaleString("es-PE",{maximumFractionDigits:2})} km</td><td>{Math.floor(row.minutes/60)}h {row.minutes%60}m</td><td>{row.missingKm+row.missingHours?`${row.missingKm} sin KM · ${row.missingHours} sin horario`:"Completo"}</td></tr>):<tr><td colSpan={6}>Sin servicios en este mes.</td></tr>}</tbody></table></div></>}</section>
}

export function AdminDailyClientMetrics(){return <DailyClientMetrics administrator/>}
export function WorkerDailyClientMetrics(){return <DailyClientMetrics administrator={false}/>}

type FindingRow={created_at:string;status:string;severity:string;description:string};
export function AdminGrowthFindingsObjectives({ month }: { month: string }){
  const {year}=useReportingYear();
  const [invoices,setInvoices]=useState<Array<{issue_date:string|null;amount_with_tax:number}>>([]),[expenses,setExpenses]=useState<ExpenseRow[]>([]),[services,setServices]=useState<DailyServiceRow[]>([]),[findings,setFindings]=useState<FindingRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{if(!supabase)return;setLoading(true);const start=`${year-1}-01-01`,end=`${year}-12-31`;void Promise.all([
    supabase.from("invoices").select("issue_date,amount_with_tax").gte("issue_date",start).lte("issue_date",end).limit(10000),
    supabase.from("expenses").select("expense_date,category,amount").gte("expense_date",start).lte("expense_date",end).limit(10000),
    supabase.from("services").select("service_date,scheduled_start,scheduled_end,km_start,km_end,clients(name)").gte("service_date",`${year}-01-01`).lte("service_date",`${year}-12-31`).limit(10000),
    supabase.from("findings").select("created_at,status,severity,description").gte("created_at",`${year}-01-01T00:00:00`).lte("created_at",`${year}-12-31T23:59:59`).limit(2000),
  ]).then(([i,e,s,f])=>{if(i.error||e.error||s.error||f.error)setError(i.error?.message||e.error?.message||s.error?.message||f.error?.message||"No se pudo cargar el análisis gerencial.");else{setInvoices((i.data||[]) as Array<{issue_date:string|null;amount_with_tax:number}>);setExpenses((e.data||[]) as ExpenseRow[]);setServices((s.data||[]) as unknown as DailyServiceRow[]);setFindings((f.data||[]) as FindingRow[])}setLoading(false)})},[year]);
  const monthKey=(targetYear:number,targetMonth:number)=>`${targetYear}-${String(targetMonth).padStart(2,"0")}`,monthNumber=Number(month.slice(5)),currentKey=month,previousDate=new Date(year,monthNumber-2,1),previousKey=monthKey(previousDate.getFullYear(),previousDate.getMonth()+1),yearAgoKey=monthKey(year-1,monthNumber),sumInvoices=(key:string)=>invoices.filter(row=>row.issue_date?.startsWith(key)).reduce((sum,row)=>sum+Number(row.amount_with_tax),0),sumExpenses=(key:string)=>expenses.filter(row=>row.expense_date.startsWith(key)).reduce((sum,row)=>sum+Number(row.amount),0),currentBilled=sumInvoices(currentKey),previousBilled=sumInvoices(previousKey),yearAgoBilled=sumInvoices(yearAgoKey),currentSpent=sumExpenses(currentKey),previousSpent=sumExpenses(previousKey),growth=(current:number,base:number)=>base>0?(current-base)/base*100:null,billingVsMonth=growth(currentBilled,previousBilled),billingVsYear=growth(currentBilled,yearAgoBilled),expenseVsMonth=growth(currentSpent,previousSpent),monthServices=services.filter(row=>row.service_date.startsWith(currentKey)),completeKm=monthServices.filter(row=>row.km_start!=null&&row.km_end!=null&&Number(row.km_end)>=Number(row.km_start)).length,kmCompleteness=monthServices.length?completeKm/monthServices.length*100:0,openFindings=findings.filter(row=>row.created_at.startsWith(currentKey)&&(row.status==="Abierto"||row.status==="En revisión")),highFindings=openFindings.filter(row=>row.severity==="Alta"||row.severity==="Crítica");
  const comparison=(value:number|null,positive=true)=>value==null?"Sin base comparable":`${value>=0?"+":""}${value.toFixed(1)}% ${positive?(value>=0?"↑":"↓"):(value<=0?"✓":"↑")}`;
  const goals=[{label:"Crecimiento mensual de facturación",target:"Meta: +10%",progress:billingVsMonth==null?0:Math.max(0,Math.min(100,billingVsMonth/10*100)),met:billingVsMonth!=null&&billingVsMonth>=10},{label:"Reducción mensual de egresos",target:"Meta: -10%",progress:expenseVsMonth==null?0:Math.max(0,Math.min(100,-expenseVsMonth/10*100)),met:expenseVsMonth!=null&&expenseVsMonth<=-10},{label:"Servicios con KM completo",target:"Meta: 95%",progress:Math.min(100,kmCompleteness/95*100),met:kmCompleteness>=95},{label:"Cerrar hallazgos pendientes",target:"Meta: 0 abiertos",progress:openFindings.length?Math.max(0,100-openFindings.length*10):100,met:openFindings.length===0}];
  return <section className="panel management-summary"><div className="panel-title"><div><span>RESUMEN GERENCIAL</span><h3>Crecimiento, hallazgos y objetivos</h3></div></div>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}{loading?<div className="empty-state"><SpinnerGap className="spin" size={28}/></div>:<><div className="management-comparisons"><article><span>Facturación del mes</span><strong>{money(currentBilled)}</strong><small>vs. {monthLabel(previousKey)}: {comparison(billingVsMonth)}</small></article><article><span>Facturación interanual</span><strong>{comparison(billingVsYear)}</strong><small>{monthLabel(yearAgoKey)}: {money(yearAgoBilled)}</small></article><article><span>Egresos del mes</span><strong>{money(currentSpent)}</strong><small>vs. {monthLabel(previousKey)}: {comparison(expenseVsMonth,false)}</small></article><article className={highFindings.length?"objective-warning":""}><span>Hallazgos abiertos</span><strong>{openFindings.length}</strong><small>{highFindings.length} de severidad alta o crítica</small></article></div><div className="objectives-grid">{goals.map(goal=><article key={goal.label} className={goal.met?"objective-met":""}><div><strong>{goal.label}</strong><span>{goal.target}</span></div><b>{goal.met?"Cumplido":"En progreso"}</b><i><span style={{width:`${goal.progress}%`}}/></i></article>)}</div>{openFindings.length>0&&<div className="findings-summary"><strong>Hallazgos prioritarios</strong>{openFindings.slice(0,4).map((finding,index)=><p key={`${finding.created_at}-${index}`}><b>{finding.severity}</b> · {finding.description}</p>)}</div>}</>}</section>
}

type DeliveryRow={id:string;service_date:string;source_day:string|null;source_plate:string|null;scheduled_start:string|null;scheduled_end:string|null;status:string;invoiced:boolean;updated_at:string;merchandise:string|null;km_start:number|null;km_end:number|null;clients:{name:string}|null;vehicles:{plate:string}|null};
const deliveryDay=(row:DeliveryRow)=>row.source_day||new Date(`${row.service_date}T12:00:00`).toLocaleDateString("es-PE",{weekday:"long"});
const deliveryPlate=(row:DeliveryRow)=>row.source_plate||row.vehicles?.plate||"";
export function DailyDeliveryRegister({administrator=false,embedded=false}:{administrator?:boolean;embedded?:boolean}){
  const now=new Date(),today=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10),currentYear=now.getFullYear(),currentMonth=String(now.getMonth()+1).padStart(2,"0"),[selectedYear,setSelectedYear]=useState(currentYear),[selectedMonth,setSelectedMonth]=useState(currentMonth),[date,setDate]=useState(today),[wholeMonth,setWholeMonth]=useState(false),[clientFilter,setClientFilter]=useState("all"),[rows,setRows]=useState<DeliveryRow[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[lastUpdated,setLastUpdated]=useState<Date|null>(null);
  const monthStart=`${selectedYear}-${selectedMonth}-01`,monthEnd=new Date(selectedYear,Number(selectedMonth),0).toISOString().slice(0,10),dateMax=selectedYear===currentYear&&selectedMonth===currentMonth?today:monthEnd,years=Array.from({length:3},(_,index)=>currentYear-index),months=Array.from({length:12},(_,index)=>String(index+1).padStart(2,"0"));
  const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError("");const result=await supabase.from("services").select("id,service_date,source_day,source_plate,scheduled_start,scheduled_end,status,invoiced,updated_at,merchandise,km_start,km_end,clients(name),vehicles(plate)").gte("service_date",monthStart).lte("service_date",monthEnd).order("service_date",{ascending:false}).order("scheduled_start",{ascending:true});if(result.error)setError(result.error.message);else{setRows((result.data||[]) as unknown as DeliveryRow[]);setLastUpdated(new Date())}setLoading(false)},[monthStart,monthEnd]);
  useEffect(()=>{void load()},[load]);
  useEffect(()=>{if(!supabase)return;const client=supabase,channel=client.channel(`daily-deliveries-${administrator?"admin":"worker"}`).on("postgres_changes",{event:"*",schema:"public",table:"services"},()=>void load()).subscribe();const timer=window.setInterval(()=>void load(),60000);return()=>{window.clearInterval(timer);void client.removeChannel(channel)}},[administrator,load]);
  const clientOptions=[...new Set(rows.flatMap(row=>splitServiceClients(row.clients?.name||"Sin cliente")))].sort((a,b)=>a.localeCompare(b,"es-PE"));
  const periodRows=wholeMonth?rows:rows.filter(row=>row.service_date===date);
  const monthClientRows=rows.filter(row=>clientFilter==="all"||splitServiceClients(row.clients?.name||"Sin cliente").includes(clientFilter));
  const visibleRows=periodRows.filter(row=>clientFilter==="all"||splitServiceClients(row.clients?.name||"Sin cliente").includes(clientFilter));
  const dailyOdometers=new Map<string,{start:number;end:number}>();
  periodRows.forEach(row=>{
    if(row.km_start==null||row.km_end==null)return;
    const start=Number(row.km_start),end=Number(row.km_end);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return;
    const plate=deliveryPlate(row),key=`${row.service_date}|${plate||row.id}`,current=dailyOdometers.get(key);
    dailyOdometers.set(key,{start:current?Math.min(current.start,start):start,end:current?Math.max(current.end,end):end});
  });
  const totalKm=[...dailyOdometers.values()].reduce((sum,reading)=>sum+reading.end-reading.start,0);
  const totalMinutes=visibleRows.reduce((sum,row)=>sum+(durationMinutes(row.scheduled_start,row.scheduled_end)||0),0),invoicedCount=visibleRows.filter(row=>row.invoiced).length,pendingInvoice=visibleRows.length-invoicedCount;
  const isTodayView=!wholeMonth&&date===today&&clientFilter==="all";
  const periodTitle=isTodayView
    ? "Salidas de hoy"
    : wholeMonth
      ? `Salidas de ${new Date(selectedYear,Number(selectedMonth)-1,2).toLocaleDateString("es-PE",{month:"long",year:"numeric"})}`
      : `Salidas del ${new Date(`${date}T12:00:00`).toLocaleDateString("es-PE",{day:"2-digit",month:"long",year:"numeric"})}`;
  const returnToToday=()=>{setSelectedYear(currentYear);setSelectedMonth(currentMonth);setDate(today);setWholeMonth(false);setClientFilter("all")};
  const filters = <section className="panel delivery-date-filter"><div className="delivery-filter-title"><span>Consultar otras salidas</span><strong>Filtra el registro por día, mes y año</strong></div><div className="delivery-period-controls"><label>Vista<select value={wholeMonth?"month":"day"} onChange={event=>setWholeMonth(event.target.value==="month")}><option value="day">Por día</option><option value="month">Por mes</option></select></label>{!wholeMonth&&<label>Día<input type="date" value={date} min={monthStart} max={dateMax} onChange={event=>{const nextDate=event.target.value;setDate(nextDate);setSelectedYear(Number(nextDate.slice(0,4)));setSelectedMonth(nextDate.slice(5,7))}}/></label>}<label>Mes<select value={selectedMonth} onChange={event=>{setSelectedMonth(event.target.value);setDate(`${selectedYear}-${event.target.value}-01`)}}>{months.map(value=><option value={value} key={value}>{new Date(2000,Number(value)-1,2).toLocaleDateString("es-PE",{month:"long"})}</option>)}</select></label><label>Año<select value={selectedYear} onChange={event=>{setSelectedYear(Number(event.target.value));setDate(`${event.target.value}-${selectedMonth}-01`)}}>{years.map(value=><option value={value} key={value}>{value}</option>)}</select></label><label>Cliente<select value={clientFilter} onChange={event=>setClientFilter(event.target.value)}><option value="all">Todos los clientes</option>{clientOptions.map(value=><option value={value} key={value}>{value}</option>)}</select></label></div></section>;
  const Container = embedded ? "section" : "main";
  if (!administrator && !embedded) {
    return (
      <main className="content worker-deliveries">
        <section className="welcome"><h2>Entregas</h2></section>
        <div className="worker-delivery-toolbar">
          {!wholeMonth && <label>
            Fecha
            <input type="date" value={date} min={`${currentYear - 2}-01-01`} max={today} onChange={event => {
              const nextDate = event.target.value;
              if (!nextDate || !event.target.validity.valid) return;
              setDate(nextDate);
              setSelectedYear(Number(nextDate.slice(0, 4)));
              setSelectedMonth(nextDate.slice(5, 7));
            }} />
          </label>}
          <button type="button" className="secondary" disabled={loading} onClick={() => void load()}>
            <ArrowsClockwise size={17} /> {loading ? "Actualizando…" : "Actualizar"}
          </button>
        </div>
        <details className="panel worker-disclosure">
          <summary>Filtros{clientFilter !== "all" ? ` · ${clientFilter}` : ""}</summary>
          {filters}
        </details>
        <div className="delivery-results-heading">
          <h3>{periodTitle}</h3>
          {!isTodayView && <button type="button" onClick={returnToToday}>Volver a hoy</button>}
        </div>
        {error ? <p className="module-error"><WarningCircle size={20} />{error}</p> : loading ? (
          <p className="worker-empty" role="status"><SpinnerGap className="spin" size={18} />Cargando entregas…</p>
        ) : visibleRows.length === 0 ? (
          <p className="panel worker-empty">No hay entregas registradas para {wholeMonth ? "este mes" : "este día"}.</p>
        ) : (
          <>
            <p className="worker-delivery-totals">
              {visibleRows.length} {visibleRows.length === 1 ? "entrega" : "entregas"} · {totalKm.toLocaleString("es-PE", { maximumFractionDigits: 2 })} km · {Math.floor(totalMinutes / 60)}h {totalMinutes % 60}m
            </p>
            <div className="worker-delivery-list">
              {visibleRows.map(row => {
                const duration = durationMinutes(row.scheduled_start, row.scheduled_end);
                return (
                  <details className="panel worker-disclosure" key={row.id}>
                    <summary>
                      <span><strong>{row.clients?.name || "Sin cliente"}</strong><small>{row.scheduled_start?.slice(0, 5) || "Sin hora"}</small></span>
                      <span className="table-status">{row.status}</span>
                    </summary>
                    <dl className="worker-delivery-detail">
                      <div><dt>Fecha</dt><dd>{row.service_date} · {deliveryDay(row)}</dd></div>
                      <div><dt>Entrega</dt><dd>{row.merchandise || "Sin detalle"}</dd></div>
                      <div><dt>Unidad</dt><dd>{deliveryPlate(row) || "Sin placa"}</dd></div>
                      <div><dt>Duración</dt><dd>{duration == null ? "Sin horario registrado" : `${Math.floor(duration / 60)}h ${duration % 60}m`}</dd></div>
                    </dl>
                  </details>
                );
              })}
            </div>
          </>
        )}
      </main>
    );
  }
  return <Container className={embedded ? "delivery-embedded" : "content"}>{!embedded && <><section className="welcome"><div><span className="live-dot">OPERACIÓN DEL DÍA · ACTUALIZACIÓN AUTOMÁTICA</span><h2>Registro de entregas diario</h2><p>Entregas por fecha, día, cliente y placa. El kilometraje se consolida una sola vez por día y unidad.</p>{lastUpdated&&<small className="last-live-update">Actualizado: {lastUpdated.toLocaleTimeString("es-PE",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</small>}</div><button className="primary" disabled={loading} onClick={()=>void load()}><ArrowsClockwise className={loading?"spin":""} size={19}/>{loading?"Actualizando…":"Actualizar"}</button></section>{error&&<div className="module-error"><WarningCircle size={20}/>{error}</div>}<div className="delivery-results-heading"><div><span>{isTodayView?"Resumen inmediato":"Consulta seleccionada"}</span><h3>{periodTitle}</h3></div>{!isTodayView&&<button type="button" onClick={returnToToday}>Volver a hoy</button>}</div><section className="metrics-grid compact delivery-metrics"><article className="metric blue"><span>{wholeMonth?"Entregas del mes":"Entregas del día"}</span><strong>{visibleRows.length}</strong></article><article className="metric purple"><span>Servicios del mes</span><strong>{monthClientRows.length}</strong></article>{administrator&&<article className="metric green"><span>Servicios facturados</span><strong>{invoicedCount}</strong></article>}{administrator&&<article className="metric amber"><span>Pendientes de facturar</span><strong>{pendingInvoice}</strong></article>}<article className="metric green"><span>{wholeMonth?"KM usado del período":"KM usado del día"}</span><strong>{totalKm.toLocaleString("es-PE",{maximumFractionDigits:2})} km</strong></article><article className="metric purple"><span>Horas de servicio</span><strong>{Math.floor(totalMinutes/60)}h {totalMinutes%60}m</strong></article></section></>}{embedded && error && <p className="module-error">{error}</p>}{embedded && filters}<section className="panel data-panel delivery-results-table">{loading?<div className="empty-state"><SpinnerGap className="spin" size={28}/>Cargando entregas…</div>:<div className="table-scroll"><table className="data-table delivery-register-table"><thead><tr><th>Fecha</th><th>Día · Columna B</th><th>Cliente(s) · Columna C</th>{administrator&&<th>Facturación · Columna D</th>}<th>Entrega</th><th>Unidad · Placa columna O</th><th>Duración</th><th>Estado</th></tr></thead><tbody>{visibleRows.length?visibleRows.map(row=>{const duration=durationMinutes(row.scheduled_start,row.scheduled_end),clients=splitServiceClients(row.clients?.name||"Sin cliente"),plate=deliveryPlate(row);return <tr key={row.id}><td>{new Date(`${row.service_date}T12:00:00`).toLocaleDateString("es-PE",{day:"2-digit",month:"short",year:"numeric"})}</td><td className="delivery-day-cell">{deliveryDay(row)}</td><td><div className="delivery-client-chips">{clients.map(client=><b key={client}>{client}</b>)}</div>{/administrativo/i.test(row.clients?.name||"")&&<span className="status amber-status">Administrativo</span>}</td>{administrator&&<td><b className={`invoice-state ${row.invoiced?"is-invoiced":"not-invoiced"}`}>{row.invoiced?"Facturado":"No facturado"}</b></td>}<td>{row.merchandise||"Sin detalle"}</td><td><strong>{plate||"Sin placa"}</strong></td><td>{duration==null?(row.service_date<today?"Sin horario registrado":"Pendiente"):`${Math.floor(duration/60)}h ${duration%60}m`}</td><td><b className="table-status">{row.status}</b></td></tr>}):<tr><td colSpan={administrator?8:7}>No hay entregas registradas para {wholeMonth?"este mes":"este día"}.</td></tr>}</tbody></table></div>}</section>{!embedded && filters}</Container>
}

export function MonthlyReports() {
  const { year } = useReportingYear();
  const [monthNumber, setMonthNumber] = useState(() => new Date().getMonth());
  const months = monthsForYear(year);
  const month = months[monthNumber];
  return (
    <main className="content admin-monthly">
      <section className="welcome">
        <h2>Reportes mensuales</h2>
        <label>Mes del reporte
          <select value={monthNumber} onChange={event => setMonthNumber(Number(event.target.value))}>
            {months.map((key, index) => <option key={key} value={index}>{monthLabel(key)}</option>)}
          </select>
        </label>
      </section>
      <AdminWeeklyReports month={month} />
      <details className="panel admin-disclosure">
        <summary>Servicios del mes</summary>
        <AdminWeeklyOperations month={month} />
      </details>
      <details className="panel admin-disclosure">
        <summary>Crecimiento, hallazgos y objetivos</summary>
        <AdminGrowthFindingsObjectives month={month} />
      </details>
    </main>
  );
}
