"use client";

import { alertRecordsChanged, type AlertRecord } from "./alert-record";
import { dispatchReadyToBill, readDispatchCheckouts } from "../lib/dispatch-billing";
import { readFinancialRows } from "../lib/financial-summary";
import { limaDate } from "../lib/worker-pay-period";

import {
  ArrowRight,
  Bell,
  CalendarCheck,
  Car,
  CaretDown,
  ChartLineUp,
  CheckCircle,
  Clock,
  CurrencyDollar,
  DotsThree,
  Gauge,
  GasPump,
  House,
  InstagramLogo,
  LinkedinLogo,
  ListChecks,
  MapPin,
  MagnifyingGlass,
  Receipt,
  Question,
  ShieldCheck,
  SignOut,
  SteeringWheel,
  TrendDown,
  TrendUp,
  UserCircle,
  Users,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoginScreen } from "./login-screen";
import { PendingApproval, TeamManagement } from "./team-management";
import { ServicesManagement } from "./services-management";
import { OperativePortal } from "./operative-portal";
import {
  BillingManagement,
  ExpensesManagement,
  FleetManagement,
} from "./admin-modules";
import { LiveOwnerDashboard } from "./owner-dashboard";
import {
  AdminWorkHoursReport,
  FindingsManagement,
  HoursManagement,
  TeamDirectory,
} from "./workforce-modules";
import { AttendanceManagement, type AttendanceSelection } from "./attendance-management";
import { GpsLive } from "./gps-live";
import { PwaInstall } from "./pwa-install";
import { FuelReport } from "./fuel-report";
import { MonthlyReports, DailyDeliveryRegister, WorkerDailyClientMetrics, WorkerWeeklyServiceSummary } from "./admin-weekly-reports";
import { ReportingYearPicker, ReportingYearProvider, useReportingYear } from "./reporting-year";
import { StaffAlertReceiver, StaffAlertsManagement } from "./staff-alerts";
import { isSupabaseConfigured, supabase } from "../lib/supabase";

type Role = "Administrador" | "Chofer" | "Auxiliar";

const roles: Role[] = ["Administrador", "Chofer", "Auxiliar"];

const weekly = [34, 52, 44, 66, 58, 75, 69, 84, 72, 91, 86, 96];
const clients = [
  { name: "Indurama", amount: 29470, color: "#2563eb" },
  { name: "Quiminap", amount: 16367, color: "#06b6d4" },
  { name: "DAR", amount: 12576, color: "#14b8a6" },
  { name: "M K & F", amount: 7990, color: "#f59e0b" },
  { name: "Mondelez", amount: 5151, color: "#8b5cf6" },
];

const services = [
  {
    time: "06:45",
    client: "DAR + Thaniyay",
    route: "Villa El Salvador → Surquillo",
    vehicle: "DFSK · BYG-761",
    status: "En ruta",
  },
  {
    time: "08:30",
    client: "Indurama",
    route: "San Isidro → Ate",
    vehicle: "Peugeot · AWX-880",
    status: "Pendiente",
  },
  {
    time: "10:15",
    client: "Quiminap",
    route: "Los Olivos → Chorrillos",
    vehicle: "DFSK · BYG-761",
    status: "Confirmado",
  },
];

function Brand() {
  return (
    <div className="brand">
      <img
        className="brand-logo"
        src="./dcs-logo-white.png"
        alt="Express by DCS Company"
      />
      <div>
        <strong>Express</strong>
        <span>Gestión de transporte</span>
      </div>
    </div>
  );
}

function Sidebar({
  role,
  view,
  setView,
  onSignOut,
}: {
  role: Role;
  view: string;
  setView: (v: string) => void;
  onSignOut: () => void;
}) {
  const owner = role === "Administrador";
  const items = owner
    ? [
        ["Resumen", House],
        ["Operaciones", SteeringWheel],
        ["GPS en vivo", MapPin],
        ["Facturación", Receipt],
        ["Caja y gastos", CurrencyDollar],
        ["Reportes mensuales", ChartLineUp],
        ["Flota", Car],
        ["Marcaciones", Clock],
        ["Incidencias", WarningCircle],
        ["Alertas al personal", Bell],
        ["Equipo", Users],
      ]
    : [
        ["Mi ruta", House],
        ["Registro de entregas diario", ListChecks],
        ["Gastos", Receipt],
        ["Mis horas", Clock],
        ["Incidencias", WarningCircle],
      ];
  const primaryViews = ["Resumen", "Operaciones", "Facturación", "Caja y gastos"];
  const moreViews = owner ? items.filter(([label]) => !primaryViews.includes(label as string)) : [];
  return (
    <aside className={owner ? "sidebar admin-sidebar" : "sidebar worker-sidebar"}>
      <Brand />
      <nav aria-label="Navegación principal">
        <span className="nav-label">MENÚ PRINCIPAL</span>
        {items.map(([label, Icon]) => (
          <button
            key={label as string}
            className={[
              owner && !primaryViews.includes(label as string) ? "admin-secondary-view" : "",
              view === label ? "active" : "",
            ].join(" ")}
            aria-current={view === label ? "page" : undefined}
            onClick={() => setView(label as string)}
          >
            <Icon size={20} weight={view === label ? "fill" : "regular"} />
            {label === "Caja y gastos" ? <><span className="admin-full-label">Caja y gastos</span><span className="admin-short-label">Caja</span></> :
              label === "Registro de entregas diario" ? "Entregas" : label as string}
          </button>
        ))}
        {owner && <button
          type="button"
          className={primaryViews.includes(view) ? "admin-more-button" : "admin-more-button active"}
          popoverTarget="admin-more-views"
          aria-label="Más módulos"
        ><DotsThree size={20} weight="bold" />Más</button>}
      </nav>
      {owner && <div id="admin-more-views" popover="auto" className="admin-more-views">
        <div className="admin-more-heading">
          <strong>Más módulos</strong>
          <button type="button" popoverTarget="admin-more-views" popoverTargetAction="hide" aria-label="Cerrar módulos"><X size={18} /></button>
        </div>
        <ul aria-label="Módulos adicionales">
          {moreViews.map(([label, Icon]) => (
            <li key={label as string}>
              <button type="button" aria-current={view === label ? "page" : undefined}
                popoverTarget="admin-more-views" popoverTargetAction="hide" onClick={() => setView(label as string)}>
                <Icon size={20} weight={view === label ? "fill" : "regular"} />{label as string}
              </button>
            </li>
          ))}
        </ul>
      </div>}
      <div className="sidebar-bottom">
        <div className="support">
          <ShieldCheck size={22} />
          <div>
            <strong>Operación protegida</strong>
            <span>Última sincronización: ahora</span>
          </div>
        </div>
        <div className="social-links">
          <a
            href="https://www.instagram.com/dcs_xpress/"
            target="_blank"
            rel="noreferrer"
            aria-label="Instagram"
          >
            <InstagramLogo size={18} />
          </a>
          <a
            href="https://www.linkedin.com/in/express-by-dcs-company-33abbb2b1/"
            target="_blank"
            rel="noreferrer"
            aria-label="LinkedIn"
          >
            <LinkedinLogo size={18} />
          </a>
          <span>@dcs_xpress</span>
        </div>
        <button className="logout" onClick={onSignOut}>
          <SignOut size={19} /> Cerrar sesión
        </button>
      </div>
    </aside>
  );
}

const searchEntries = [
  {
    label: "Resumen",
    keywords: "dashboard indicadores reporte gerencial",
    roles: ["Administrador"],
  },
  {
    label: "Operaciones",
    keywords: "servicios rutas transportes agenda",
    roles: ["Administrador"],
  },
  {
    label: "GPS en vivo",
    keywords: "mapa unidades ubicación vehículos inkacel",
    roles: ["Administrador"],
  },
  {
    label: "Clientes",
    keywords: "empresas ruc contactos",
    roles: ["Administrador"],
  },
  {
    label: "Facturación",
    keywords: "facturas importes cobros ingresos cliente",
    roles: ["Administrador"],
  },
  {
    label: "Caja y gastos",
    keywords: "egresos gasolina combustible peaje estacionamiento",
    roles: ["Administrador"],
  },
  {
    label: "Flota",
    keywords: "van unidades kilometraje vehículos mantenimiento",
    roles: ["Administrador"],
  },
  {
    label: "Equipo",
    keywords: "trabajadores usuarios chofer auxiliar horas",
    roles: ["Administrador"],
  },
  {
    label: "Marcaciones",
    keywords: "asistencia entrada salida ubicación fotos evidencia",
    roles: ["Administrador"],
  },
  {
    label: "Mi ruta",
    keywords: "turno asistencia inicio trabajo servicios asignados agenda rutas clientes",
    roles: ["Chofer", "Auxiliar"],
  },
  {
    label: "Gastos",
    keywords: "gasolina combustible peaje estacionamiento comprobante",
    roles: ["Chofer", "Auxiliar"],
  },
  {
    label: "Mis horas",
    keywords: "horario asistencia semana trabajador",
    roles: ["Chofer", "Auxiliar"],
  },
  {
    label: "Incidencias",
    keywords: "hallazgos alertas problemas observaciones",
    roles: ["Chofer", "Auxiliar"],
  },
] as const;

function GlobalSearch({
  role,
  onNavigate,
}: {
  role: Role;
  onNavigate: (view: string) => void;
}) {
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase("es-PE");
  const results = searchEntries.filter(
    (entry) =>
      entry.roles.some((item) => item === role) &&
      `${entry.label} ${entry.keywords}`
        .toLocaleLowerCase("es-PE")
        .includes(normalized),
  );
  const choose = (label: string) => {
    onNavigate(label);
    setQuery("");
  };
  return (
    <div className="global-search">
      <MagnifyingGlass size={18} />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar módulos y herramientas..."
        aria-label="Buscar en DCS"
      />
      {normalized && (
        <div className="search-results">
          {results.length ? (
            results.map((entry) => (
              <button key={entry.label} onClick={() => choose(entry.label)}>
                <MagnifyingGlass size={15} />
                <span>
                  <strong>{entry.label}</strong>
                  <small>{entry.keywords}</small>
                </span>
              </button>
            ))
          ) : (
            <p>No encontramos una herramienta con ese nombre.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Header({
  role,
  email,
  onNavigate,
  onOpenRecord,
  onShowGuide,
  onSignOut,
}: {
  role: Role;
  email: string;
  onNavigate: (view: string) => void;
  onOpenRecord: (record: AlertRecord) => void;
  onShowGuide: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [noticeError, setNoticeError] = useState("");
  const [busyService, setBusyService] = useState("");
  const noticeSequence = useRef(0);
  const refreshNotices = useRef<() => void>(() => {});
  const [notices, setNotices] = useState({
    findings: [] as Array<{ id: string; description: string }>,
    expenses: [] as Array<{ id: string; expense_date: string; concept: string }>,
    voucherCount: 0,
    voucherTotal: 0,
    weeklyTotal: 0,
    billableServices: [] as Array<{
      id: string;
      service_date: string;
      destination: string | null;
      billing_remind_at: string | null;
      clients: { name: string } | null;
      vehicles: { plate: string } | null;
    }>,
  });
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const weekStart = new Date();
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekDate = weekStart.toISOString().slice(0, 10);
    let cancelled = false;
    const loadNotices = async () => {
      const request = ++noticeSequence.current;
      const today = limaDate();
      const canTrackBilling = role === "Administrador";
      const [findingResult, expenseResult, dailyResult, weeklyResult, serviceResult, checkoutResult] =
        await Promise.all([
          client
            .from("findings")
            .select("id,description").order("created_at", { ascending: false })
            .in("status", ["Abierto", "En revisión"]),
          client
            .from("expenses")
            .select("id,expense_date,concept").order("expense_date", { ascending: false })
            .eq("source_system", "dcs_app")
            .eq("status", "Pendiente"),
          client
            .from("expenses")
            .select("amount")
            .eq("source_system", "dcs_app")
            .not("receipt_url", "is", null)
            .neq("status", "Rechazado")
            .eq("expense_date", new Date().toISOString().slice(0, 10)),
          client
            .from("expenses")
            .select("amount")
            .eq("source_system", "dcs_app")
            .not("receipt_url", "is", null)
            .neq("status", "Rechazado")
            .gte("expense_date", weekDate),
          canTrackBilling ? readFinancialRows((start, end) => client
            .from("services")
            .select("id,service_date,status,source_system,service_assignments(user_id),destination,billing_remind_at,clients(name),vehicles(plate)")
            .neq("status", "Cancelado")
            .eq("invoiced", false)
            .lte("service_date", today)
            .or(`status.eq.Completado,source_system.eq.google_sheets,service_date.eq.${today}`)
            .or(`billing_remind_at.is.null,billing_remind_at.lte.${new Date().toISOString()}`)
            .order("service_date", { ascending: false })
            .order("id").range(start, end)) : { data: [] },
          canTrackBilling ? readDispatchCheckouts(client, today) : { data: [] },
        ]);
      if (cancelled || request !== noticeSequence.current) return;
      setNotices({
        findings: findingResult.data ?? [],
        expenses: expenseResult.data ?? [],
        voucherCount: dailyResult.data?.length ?? 0,
        voucherTotal:
          dailyResult.data?.reduce(
            (sum, expense) => sum + Number(expense.amount),
            0,
          ) ?? 0,
        weeklyTotal:
          weeklyResult.data?.reduce(
            (sum, expense) => sum + Number(expense.amount),
            0,
          ) ?? 0,
        billableServices: (serviceResult.data ?? []).filter(service =>
          dispatchReadyToBill(service, today, checkoutResult.data ?? [])).slice(0, 20) as unknown as Array<{
          id: string;
          service_date: string;
          destination: string | null;
          billing_remind_at: string | null;
          clients: { name: string } | null;
          vehicles: { plate: string } | null;
        }>,
      });
    };
    refreshNotices.current = () => void loadNotices();
    void loadNotices();
    const refreshTimer = window.setInterval(() => void loadNotices(), 30000);
    const refreshOnFocus = () => void loadNotices();
    window.addEventListener("focus", refreshOnFocus);
    if (role !== "Administrador") return () => { cancelled = true; window.clearInterval(refreshTimer); window.removeEventListener("focus", refreshOnFocus); };
    window.addEventListener(alertRecordsChanged, refreshOnFocus);
    const channel = client
      .channel("admin-operational-alerts")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "expenses" },
        () => void loadNotices(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "services" },
        () => void loadNotices(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "findings" }, () => void loadNotices())
      .subscribe();
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener(alertRecordsChanged, refreshOnFocus);
      void client.removeChannel(channel);
    };
  }, [role]);
  const handleBillingAlert = async (serviceId: string, action: "invoiced" | "tomorrow") => {
    if (!supabase || busyService) return;
    setBusyService(serviceId);
    setNoticeError("");
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(8, 0, 0, 0);
    const update = action === "invoiced"
      ? { invoiced: true, billing_remind_at: null, updated_at: new Date().toISOString() }
      : { billing_remind_at: tomorrow.toISOString(), updated_at: new Date().toISOString() };
    const result = await supabase.from("services").update(update).eq("id", serviceId).select("id").maybeSingle();
    if (!result.error && result.data) {
      noticeSequence.current++;
      setNotices((current) => ({
        ...current,
        billableServices: current.billableServices.filter((service) => service.id !== serviceId),
      }));
      refreshNotices.current();
    } else {
      setNoticeError(result.error?.message || "No se confirmó el cambio de la alerta.");
    }
    setBusyService("");
  };
  const openRecord = (record: AlertRecord) => { onOpenRecord(record); setOpen(false); };
  const total = notices.findings.length + notices.expenses.length + notices.billableServices.length;
  const todayLabel = new Intl.DateTimeFormat("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  })
    .format(new Date())
    .toLocaleUpperCase("es-PE");
  return (
    <header className="topbar">
      <div>
        <span className="eyebrow">{todayLabel}</span>
        <h1>
          {role === "Administrador"
            ? "Panel administrativo"
            : `Portal de ${role.toLowerCase()}`}
        </h1>
      </div>
      <div className="header-actions">
        {role === "Administrador" && <ReportingYearPicker />}
        <GlobalSearch role={role} onNavigate={onNavigate} />
        <button className="icon-button guide-help-button" onClick={onShowGuide} aria-label="Abrir guía de uso" title="Guía de uso"><Question size={21}/></button>
        <PwaInstall />
        <div className="notification-wrap">
          <button
            className="icon-button"
            onClick={() => { if (!open) refreshNotices.current(); setOpen(!open); }}
            aria-label="Notificaciones"
          >
            <Bell size={21} />
            {total > 0 && <i>{total}</i>}
          </button>
          {open && (
            <div className="notification-menu">
              <strong>Notificaciones</strong>
              {noticeError && <p className="module-error" role="alert">{noticeError}</p>}
              {role === "Administrador" && notices.billableServices.length > 0 && (
                <div className="billing-alert">
                  <CurrencyDollar size={18} />
                  <span>
                    <b>
                      {notices.billableServices.length} despachos pendientes de facturar
                    </b>
                    <small>Revisar y facturar al cierre del día.</small>
                    {notices.billableServices.map((service) => (
                      <span className="billing-alert-item" key={service.id}>
                        <small>
                          {service.service_date} · {service.destination || "Sin destino registrado"} · {service.clients?.name || "Cliente pendiente"} · {service.vehicles?.plate || "Sin unidad"}
                        </small>
                        <span>
                          <button onClick={() => openRecord({ kind: "billable", id: service.id, date: service.service_date })}>Ver entrega</button>
                          <button disabled={Boolean(busyService)} onClick={() => void handleBillingAlert(service.id, "invoiced")}>Ya facturado</button>
                          <button disabled={Boolean(busyService)} className="remind-button" onClick={() => void handleBillingAlert(service.id, "tomorrow")}>Recordar mañana</button>
                        </span>
                      </span>
                    ))}

                  </span>
                </div>
              )}
              {role === "Administrador" && (
                <div className="voucher-alert">
                  <Receipt size={18} />
                  <span>
                    <b>
                      Resumen 5:00 p. m.: {notices.voucherCount} vouchers · S/{" "}
                      {notices.voucherTotal.toFixed(2)}
                    </b>
                    <small>
                      Acumulado semanal: S/ {notices.weeklyTotal.toFixed(2)}
                    </small>
                    <button
                      onClick={() => {
                        onNavigate("Caja y gastos");
                        setOpen(false);
                      }}
                    >
                      Revisar comprobantes
                    </button>
                  </span>
                </div>
              )}
              {role === "Administrador" && notices.findings.map(finding => <div key={finding.id}>
                <WarningCircle size={18} /><button type="button" className="alert-record-link" onClick={() => openRecord({ kind: "finding", id: finding.id })}>{finding.description}</button>
              </div>)}
              {role === "Administrador" && notices.expenses.map(expense => <div key={expense.id}>
                <Receipt size={18} /><button type="button" className="alert-record-link" onClick={() => openRecord({ kind: "expense", id: expense.id, date: expense.expense_date })}>{expense.concept}</button>
              </div>)}
              {role !== "Administrador" && notices.findings.length > 0 && <button type="button" onClick={() => { onNavigate("Incidencias"); setOpen(false); }}>Incidencias abiertas: {notices.findings.length}</button>}
              {total === 0 && <small>Todo está al día.</small>}
            </div>
          )}
        </div>
        <div className="role-picker">
          <UserCircle size={26} weight="duotone" />
          <div>
            <span>{email}</span>
            <strong>{role}</strong>
          </div>
        </div>
        <button
          className="icon-button topbar-signout"
          onClick={onSignOut}
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
        >
          <SignOut size={21} />
        </button>
      </div>
    </header>
  );
}

function Metric({
  title,
  value,
  note,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string;
  note: string;
  icon: any;
  tone: string;
}) {
  return (
    <article className={`metric ${tone}`}>
      <div className="metric-head">
        <span>{title}</span>
        <i>
          <Icon size={22} weight="duotone" />
        </i>
      </div>
      <strong>{value}</strong>
      <small>
        {note.includes("+") ? (
          <TrendUp size={14} />
        ) : note.includes("-") ? (
          <TrendDown size={14} />
        ) : (
          <CheckCircle size={14} />
        )}
        {note}
      </small>
    </article>
  );
}

function OwnerDashboard() {
  const max = Math.max(...weekly);
  const total = clients.reduce((a, b) => a + b.amount, 0);
  return (
    <main className="content">
      <section className="welcome">
        <div>
          <span className="live-dot">EN VIVO</span>
          <h2>Buenos días, equipo DCS</h2>
          <p>Esta es la situación general de la operación al día de hoy.</p>
        </div>
        <button className="primary">
          <ChartLineUp size={19} /> Generar reporte
        </button>
      </section>
      <section className="metrics-grid">
        <Metric
          title="Facturación 2026"
          value="S/ 78,222.81"
          note="+12.4% frente al mes anterior"
          icon={CurrencyDollar}
          tone="blue"
        />
        <Metric
          title="Cobrado"
          value="S/ 67,150.52"
          note="85.8% de la facturación"
          icon={CheckCircle}
          tone="green"
        />
        <Metric
          title="Pendiente"
          value="S/ 9,618.77"
          note="13 facturas por cobrar"
          icon={Clock}
          tone="amber"
        />
        <Metric
          title="Servicios"
          value="144"
          note="+18 servicios este mes"
          icon={SteeringWheel}
          tone="purple"
        />
      </section>
      <section className="dashboard-grid">
        <article className="panel chart-panel span-2">
          <div className="panel-title">
            <div>
              <span>RENDIMIENTO OPERATIVO</span>
              <h3>Servicios de las últimas 12 semanas</h3>
            </div>
            <button>
              Últimas 12 semanas <CaretDown size={14} />
            </button>
          </div>
          <div className="bar-chart">
            {weekly.map((v, i) => (
              <div className="bar-col" key={i}>
                <span style={{ height: `${(v / max) * 100}%` }}>
                  <b>{v}</b>
                </span>
                <small>S{i + 1}</small>
              </div>
            ))}
          </div>
        </article>
        <article className="panel">
          <div className="panel-title">
            <div>
              <span>FACTURACIÓN</span>
              <h3>Principales clientes</h3>
            </div>
          </div>
          <div className="client-list">
            {clients.map((c) => (
              <div key={c.name}>
                <div>
                  <span>{c.name}</span>
                  <strong>S/ {c.amount.toLocaleString("es-PE")}</strong>
                </div>
                <i>
                  <b
                    style={{
                      width: `${(c.amount / total) * 260}%`,
                      background: c.color,
                    }}
                  />
                </i>
              </div>
            ))}
          </div>
        </article>
        <article className="panel vehicle-card">
          <div className="panel-title">
            <div>
              <span>FLOTA</span>
              <h3>Estado de unidades</h3>
            </div>
            <Gauge size={26} />
          </div>
          <div className="vehicle">
            <i className="vehicle-icon">
              <Car size={26} />
            </i>
            <div>
              <strong>DFSK · BYG-761</strong>
              <span>Operativa · 69,360 km</span>
            </div>
            <b className="status green-status">En ruta</b>
          </div>
          <div className="vehicle">
            <i className="vehicle-icon">
              <Car size={26} />
            </i>
            <div>
              <strong>Peugeot · AWX-880</strong>
              <span>Operativa · 114,834 km</span>
            </div>
            <b className="status blue-status">Disponible</b>
          </div>
          <div className="fuel-row">
            <GasPump size={22} />
            <div>
              <span>Combustible registrado</span>
              <strong>S/ 4,344.11</strong>
            </div>
          </div>
        </article>
        <article className="panel span-2">
          <div className="panel-title">
            <div>
              <span>CONTROL</span>
              <h3>Alertas que necesitan atención</h3>
            </div>
            <button>Ver todas</button>
          </div>
          <div className="alerts">
            <div className="alert red">
              <WarningCircle size={22} />
              <div>
                <strong>24 registros incompletos</strong>
                <span>Faltan horas, kilometraje o unidad.</span>
              </div>
              <b>Alta</b>
            </div>
            <div className="alert amber">
              <Receipt size={22} />
              <div>
                <strong>13 facturas pendientes</strong>
                <span>Revisar vencimientos y seguimiento de cobro.</span>
              </div>
              <b>Media</b>
            </div>
            <div className="alert teal">
              <Gauge size={22} />
              <div>
                <strong>12 fechas históricas ambiguas</strong>
                <span>Requieren validación día/mes.</span>
              </div>
              <b>Control</b>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}

function OperativePortalPreview({ role }: { role: Role }) {
  const [started, setStarted] = useState(false);
  return (
    <main className="content">
      <section className="welcome operative">
        <div>
          <span className="live-dot">JORNADA DE HOY</span>
          <h2>
            Hola,{" "}
            {role === "Chofer"
              ? "Lolo"
              : role === "Auxiliar"
                ? "Nico"
                : "Coordinación"}
          </h2>
          <p>Tienes 3 servicios programados para hoy.</p>
        </div>
        <button
          className={started ? "primary completed" : "primary"}
          onClick={() => setStarted(!started)}
        >
          {started ? <CheckCircle size={19} /> : <Clock size={19} />}
          {started ? "Jornada iniciada · 06:42" : "Iniciar jornada"}
        </button>
      </section>
      <section className="operative-grid">
        <div className="schedule">
          <div className="section-heading">
            <div>
              <span>AGENDA</span>
              <h3>Servicios asignados</h3>
            </div>
            <b>Hoy · 3 servicios</b>
          </div>
          {services.map((s, i) => (
            <article className="service" key={s.client}>
              <div className="timeline">
                <strong>{s.time}</strong>
                <i className={i === 0 ? "current" : ""} />
              </div>
              <div className="service-main">
                <div className="service-top">
                  <div>
                    <span>Servicio #{428 + i}</span>
                    <h3>{s.client}</h3>
                  </div>
                  <b
                    className={`status ${s.status === "En ruta" ? "green-status" : s.status === "Confirmado" ? "blue-status" : "amber-status"}`}
                  >
                    {s.status}
                  </b>
                </div>
                <p>
                  <MapPin size={17} />
                  {s.route}
                </p>
                <p>
                  <Car size={17} />
                  {s.vehicle}
                </p>
                <div className="service-actions">
                  <button>Ver detalle</button>
                  {i === 0 && (
                    <button className="primary small">Registrar avance</button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        <aside className="quick-panel">
          <article className="panel shift">
            <span>MI JORNADA</span>
            <div className="shift-time">
              <Clock size={30} weight="duotone" />
              <strong>{started ? "03:18:42" : "00:00:00"}</strong>
            </div>
            <div>
              <span>Ingreso</span>
              <b>{started ? "06:42" : ""}</b>
            </div>
            <div>
              <span>Servicios completados</span>
              <b>0 de 3</b>
            </div>
          </article>
          <article className="panel">
            <div className="panel-title">
              <div>
                <span>ACCESOS RÁPIDOS</span>
                <h3>Registrar información</h3>
              </div>
            </div>
            <div className="quick-actions">
              <button>
                <Gauge size={24} />
                <span>Kilometraje</span>
              </button>
              <button>
                <GasPump size={24} />
                <span>Combustible</span>
              </button>
              <button>
                <Receipt size={24} />
                <span>Gasto</span>
              </button>
              <button>
                <WarningCircle size={24} />
                <span>Incidencia</span>
              </button>
            </div>
          </article>
          <article className="panel weekly">
            <span>RESUMEN SEMANAL</span>
            <div>
              <strong>42h 35m</strong>
              <small>Horas trabajadas</small>
            </div>
            <div>
              <strong>684 km</strong>
              <small>Recorridos</small>
            </div>
          </article>
        </aside>
      </section>
    </main>
  );
}

function roleFromSession(session: Session): Role {
  const requested = session.user.app_metadata?.role as string | undefined;
  return roles.includes(requested as Role) ? (requested as Role) : "Chofer";
}

type GuideStep={view:string;title:string;description:string};
const adminGuide:GuideStep[]=[
  {view:"Resumen",title:"Resumen",description:"Consulta indicadores en tiempo real, alertas y genera reportes gerenciales en CSV o PDF."},
  {view:"Operaciones",title:"Operaciones",description:"Programa servicios, asigna personal y unidades, y controla el estado de cada recorrido."},
  {view:"GPS en vivo",title:"GPS en vivo",description:"Revisa la ubicación enviada por Inkacel y abre el mapa completo cuando necesites más detalle."},
  {view:"Operaciones",title:"Consultar otras salidas",description:"Consulta entregas por día o mes, año y cliente en Operaciones."},
  {view:"Facturación",title:"Facturación",description:"Convierte servicios cerrados en facturas y controla importes cobrados o pendientes."},
  {view:"Caja y gastos",title:"Caja y gastos",description:"Revisa comprobantes, aprueba o rechaza gastos y descarga la carpeta semanal."},
  {view:"Flota",title:"Flota",description:"Administra placas, kilometraje, combustible y disponibilidad de las unidades."},
  {view:"Marcaciones",title:"Marcaciones",description:"Audita entradas, salidas, ubicación, fotos y solicitudes de corrección del personal."},
  {view:"Alertas al personal",title:"Alertas al personal",description:"Envía avisos con sonido o vibración a choferes, auxiliares o a todo el equipo operativo."},
  {view:"Equipo",title:"Equipo",description:"Aprueba usuarios, asigna cargos y unidades, y administra quién puede ingresar a la app."},
];
const workerGuide:GuideStep[]=[
  {view:"Mi ruta",title:"Mi ruta",description:"Inicia o cierra tu jornada con ubicación y foto, consulta servicios y registra avances."},
  {view:"Registro de entregas diario",title:"Registro de entregas diario",description:"Consulta tus entregas asignadas para cada día con cliente, ruta, unidad, KM y duración."},
  {view:"Gastos",title:"Gastos",description:"Registra combustible, peajes u otros gastos con cliente, unidad y foto del comprobante."},
  {view:"Mis horas",title:"Mis horas",description:"Consulta tus jornadas, horas registradas y estado de cada marcación."},
  {view:"Incidencias",title:"Incidencias",description:"Reporta problemas del servicio o la unidad para que administración pueda atenderlos."},
];

function OnboardingGuide({role,onNavigate,onFinish}:{role:Role;onNavigate:(view:string)=>void;onFinish:()=>void}){
  const steps=role==="Administrador"?adminGuide:workerGuide;
  const [index,setIndex]=useState(0);
  const step=steps[index];
  useEffect(()=>{onNavigate(step.view)},[step.view,onNavigate]);
  return <div className="guide-backdrop"><section className="guide-card" role="dialog" aria-modal="true" aria-labelledby="guide-title"><button className="guide-close" onClick={onFinish} aria-label="Omitir guía"><X size={19}/></button><div className="guide-progress"><span style={{width:`${((index+1)/steps.length)*100}%`}}/></div><small>PASO {index+1} DE {steps.length} · {role.toUpperCase()}</small><i><Question size={30} weight="duotone"/></i><h2 id="guide-title">{step.title}</h2><p>{step.description}</p><div className="guide-actions"><button onClick={onFinish}>Omitir</button>{index>0&&<button onClick={()=>setIndex(current=>current-1)}>Anterior</button>}<button className="primary" onClick={()=>index===steps.length-1?onFinish():setIndex(current=>current+1)}>{index===steps.length-1?"Comenzar":"Siguiente"}<ArrowRight size={17}/></button></div></section></div>;
}


function AttendanceWorkspace() {
  const { year } = useReportingYear();
  const [view, setView] = useState<"pay" | "attendance">("pay");
  const [selection, setSelection] = useState<AttendanceSelection>();
  return <>
    <nav className="content workspace-switch" aria-label="Marcaciones">
      <button type="button" className={view === "pay" ? "primary" : "secondary"} aria-pressed={view === "pay"} onClick={() => setView("pay")}>Pagos</button>
      <button type="button" className={view === "attendance" ? "primary" : "secondary"} aria-pressed={view === "attendance"} onClick={() => { setSelection(undefined); setView("attendance"); }}>Asistencia</button>
    </nav>
    <div className="content workspace-panel" hidden={view !== "pay"}>
      <AdminWorkHoursReport onViewAttendance={item => { setSelection(item); setView("attendance"); }} />
    </div>
    {view === "attendance" && <AttendanceManagement
      key={selection ? `${selection.userId}:${selection.start}:${selection.end}` : year}
      selection={selection}
      onClearSelection={() => setSelection(undefined)}
    />}
  </>;
}

function Dashboard({ session }: { session: Session }) {
  const role = roleFromSession(session);
  const owner = role === "Administrador";
  const operationsManager = owner;
  const defaultView=owner?"Resumen":"Mi ruta";
  const allowedViews=useMemo(()=>owner?["Resumen","Operaciones","GPS en vivo","Facturación","Caja y gastos","Reportes mensuales","Flota","Marcaciones","Incidencias","Alertas al personal","Equipo"]:["Mi ruta","Registro de entregas diario","Gastos","Mis horas","Incidencias"],[owner]);
  const viewKey=`dcs_last_view_${session.user.id}_${role}`;
  const [view, setView] = useState(defaultView);
  const [alertRecord, setAlertRecord] = useState<AlertRecord>();
  const [consultDeliveries, setConsultDeliveries] = useState(false);
  const [showGuide,setShowGuide]=useState(false);
  const guideKey=`dcs_guide_v1_${session.user.id}_${role}`;
  const navigateView=useCallback((next:string,replace=false,record?:AlertRecord)=>{
    if(!allowedViews.includes(next))return;
    setView(next);setAlertRecord(record);setConsultDeliveries(false);localStorage.setItem(viewKey,next);
    const state={...window.history.state,dcsView:next,dcsAlert:record};
    if(replace)window.history.replaceState(state,"");else window.history.pushState(state,"");
  },[allowedViews,viewKey]);
  useEffect(()=>{
    const saved=localStorage.getItem(viewKey),initial=saved&&allowedViews.includes(saved)?saved:defaultView;
    setView(initial);window.history.replaceState({...window.history.state,dcsView:initial},"");
    const restore=(event:PopStateEvent)=>{setAlertRecord(event.state?.dcsAlert);setConsultDeliveries(false);const previous=event.state?.dcsView;const next=allowedViews.includes(previous)?previous:(localStorage.getItem(viewKey)||defaultView);setView(allowedViews.includes(next)?next:defaultView);localStorage.setItem(viewKey,allowedViews.includes(next)?next:defaultView)};
    window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);
  },[allowedViews,defaultView,viewKey]);
  useEffect(() => {
    if (owner) setShowGuide(localStorage.getItem(guideKey) !== "completed");
  }, [guideKey, owner]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  const finishGuide=()=>{localStorage.setItem(guideKey,"completed");setShowGuide(false)};
  const signOut = () => {
    if (!window.confirm("¿Deseas cerrar tu sesión?")) return;
    localStorage.removeItem("dcs_remember_session");
    sessionStorage.removeItem("dcs_temporary_session");
    void supabase?.auth.signOut();
  };
  const openAlertRecord = (record: AlertRecord) => {
    const destination = { service: "Operaciones", billable: "Facturación", invoice: "Facturación", finding: "Incidencias", expense: "Caja y gastos" }[record.kind];
    navigateView(destination, false, record);
  };
  const content =
    view === "Registro de entregas diario" ? (
      <><DailyDeliveryRegister administrator={owner} />{!owner && <section className="content worker-delivery-summary">
        <details className="panel worker-disclosure"><summary>Resumen de servicios asignados</summary>
          <WorkerWeeklyServiceSummary /><WorkerDailyClientMetrics />
        </details>
      </section>}</>
    ) : owner && view === "Equipo" ? (
      <TeamManagement />
    ) : owner && view === "Marcaciones" ? (
      <AttendanceWorkspace />
    ) : owner && view === "Alertas al personal" ? (
      <StaffAlertsManagement session={session} />
    ) : operationsManager && view === "Operaciones" ? (
      <><div className="content operation-history-toggle"><button className="secondary" type="button" onClick={() => setConsultDeliveries(value => !value)}>{consultDeliveries ? "Volver a la agenda operativa" : "Consultar otras salidas"}</button></div>
      <div hidden={consultDeliveries}><ServicesManagement key={alertRecord?.id || "operations"} alertId={alertRecord?.kind === "service" ? alertRecord.id : undefined} /></div>
      {consultDeliveries && <div className="content"><DailyDeliveryRegister administrator embedded /></div>}</>
    ) : operationsManager && view === "GPS en vivo" ? (
      <GpsLive />
    ) : view === "Incidencias" ? (
      <FindingsManagement key={alertRecord?.id || "findings"} canManage={operationsManager} alertId={alertRecord?.kind === "finding" ? alertRecord.id : undefined} />
    ) : !operationsManager && view === "Mis horas" ? (
      <HoursManagement role={role as "Chofer" | "Auxiliar"} userId={session.user.id} />
    ) : !operationsManager && view === "Gastos" ? (
      <OperativePortal
        role={role as "Chofer" | "Auxiliar"}
        session={session}
        initialAction="expense"
      />
    ) : owner && view === "Facturación" ? (
      <BillingManagement key={alertRecord?.id || "billing"} alert={alertRecord} />
    ) : owner && view === "Caja y gastos" ? (
      <ExpensesManagement key={alertRecord?.id || "expenses"} alert={alertRecord} />
    ) : owner && view === "Reportes mensuales" ? (
      <MonthlyReports />
    ) : owner && view === "Flota" ? (
      <FleetManagement />
    ) : owner ? (
    <><LiveOwnerDashboard onNavigate={navigateView} onOpenRecord={openAlertRecord} /><FuelReport /></>
    ) : (
      <OperativePortal role={role as "Chofer" | "Auxiliar"} session={session} onViewPay={() => navigateView("Mis horas")} />
    );
  return (
    <ReportingYearProvider><div className="app-shell">
      <Sidebar role={role} view={view} setView={navigateView} onSignOut={signOut} />
      <div className="main-area">
        <Header
          role={role}
          email={session.user.email ?? "Usuario DCS"}
          onNavigate={navigateView}
          onOpenRecord={openAlertRecord}
          onShowGuide={()=>setShowGuide(true)}
          onSignOut={signOut}
        />
        {content}
        {!owner && <StaffAlertReceiver session={session} role={role as "Chofer" | "Auxiliar"} />}
      </div>
      {showGuide&&<OnboardingGuide role={role} onNavigate={(next)=>navigateView(next,true)} onFinish={finishGuide}/>}
    </div></ReportingYearProvider>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [active, setActive] = useState<boolean | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    void (async () => {
      const temporary =
        localStorage.getItem("dcs_remember_session") === "false";
      const tabIsActive =
        sessionStorage.getItem("dcs_temporary_session") === "active";
      if (temporary && !tabIsActive) await client.auth.signOut();
      const { data } = await client.auth.getSession();
      setSession(data.session);
      setLoading(false);
    })();
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setActive(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    void supabase
      .from("profiles")
      .select("active")
      .eq("id", session.user.id)
      .single()
      .then(({ data, error }) =>
        setActive(error ? true : Boolean(data?.active)),
      );
  }, [session]);

  if (loading)
    return (
      <div className="auth-loading">
        <img src="./dcs-logo.png" alt="Express" />
        <span>Validando sesión…</span>
      </div>
    );
  if (!session) return <LoginScreen />;
  if (active === null)
    return (
      <div className="auth-loading">
        <img src="./dcs-logo.png" alt="Express" />
        <span>Validando permisos…</span>
      </div>
    );
  if (!active)
    return (
      <PendingApproval
        email={session.user.email ?? "Usuario DCS"}
        onSignOut={() => {
          void supabase?.auth.signOut();
        }}
      />
    );
  return <Dashboard session={session} />;
}
