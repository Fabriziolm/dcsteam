"use client";

import {
  Camera,
  Car,
  CheckCircle,
  Clock,
  Gauge,
  GasPump,
  ImageSquare,
  MapPin,
  NavigationArrow,
  Receipt,
  SpinnerGap,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import type { Session } from "@supabase/supabase-js";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatPayMinutes, summarizeWorkerPay } from "../lib/worker-pay-period";
import { usePayCalendar } from "./use-pay-calendar";

type Role = "Chofer" | "Auxiliar";
type Client = { id: string; name: string };
type Vehicle = { id: string; name: string; plate: string; current_km: number };
const expenseClientNames = [
  "Indurama",
  "Quiminap",
  "Thaniyay",
  "DAR",
  "Healing",
  "ROE",
  "Calderon",
  "Mondelez",
  "INVERSIONES M K & F SAC",
];
const normalizeName = (value: string) =>
  value.trim().toLocaleLowerCase("es-PE");
const localDateKey = (date = new Date()) => {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return offsetDate.toISOString().slice(0, 10);
};
type Service = {
  id: string;
  service_date: string;
  scheduled_start: string | null;
  status: string;
  origin: string | null;
  destination: string | null;
  destination_lat: number | null;
  destination_lng: number | null;
  merchandise: string | null;
  km_start: number | null;
  km_end: number | null;
  vehicle_id: string | null;
  clients: { name: string } | null;
  vehicles: { name: string; plate: string; current_km: number } | null;
};
type PersonalAttendance = {
  id: string;
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  break_minutes: number;
};
type Holiday = { holiday_date: string; credited_hours: number };
const distanceKm=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>{const radians=(value:number)=>value*Math.PI/180,dLat=radians(b.lat-a.lat),dLng=radians(b.lng-a.lng),lat1=radians(a.lat),lat2=radians(b.lat),value=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;return 6371*2*Math.atan2(Math.sqrt(value),Math.sqrt(1-value))};
type Action =
  "attendance" | "attendance-correction" | "km" | "fuel" | "expense" | "finding" | "detail" | "progress" | null;

function AttendanceCamera({file,onCapture}:{file:File|null;onCapture:(file:File|null)=>void}) {
  const videoRef=useRef<HTMLVideoElement>(null),streamRef=useRef<MediaStream|null>(null);
  const [cameraOpen,setCameraOpen]=useState(false),[cameraError,setCameraError]=useState("");
  const [preview,setPreview]=useState("");
  const stopCamera=useCallback(()=>{streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;setCameraOpen(false)},[]);
  useEffect(()=>()=>stopCamera(),[stopCamera]);
  useEffect(()=>{if(cameraOpen&&videoRef.current&&streamRef.current){videoRef.current.srcObject=streamRef.current;void videoRef.current.play()}},[cameraOpen]);
  useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
  async function startCamera(){
    setCameraError("");
    if(!navigator.mediaDevices?.getUserMedia){setCameraError("Este navegador no permite usar la cámara dentro de la app.");return}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:960}},audio:false});
      streamRef.current=stream;setCameraOpen(true);
    }catch{setCameraError("Permite el acceso a la cámara en la configuración del navegador.")}
  }
  function capture(){
    const video=videoRef.current;if(!video||!video.videoWidth){setCameraError("La cámara aún está iniciando. Inténtalo nuevamente.");return}
    const scale=Math.min(1,1280/video.videoWidth),canvas=document.createElement("canvas");
    canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
    canvas.getContext("2d")?.drawImage(video,0,0,canvas.width,canvas.height);
    canvas.toBlob(blob=>{if(!blob){setCameraError("No se pudo capturar la imagen.");return}onCapture(new File([blob],`marcacion_${Date.now()}.jpg`,{type:"image/jpeg"}));stopCamera()},"image/jpeg",0.72);
  }
  return <div className="attendance-camera">
    {cameraOpen?<><video ref={videoRef} autoPlay muted playsInline/><div className="camera-actions"><button type="button" onClick={stopCamera}>Cancelar</button><button type="button" className="primary" onClick={capture}><Camera size={19}/>Capturar foto</button></div></>:preview?<><img src={preview} alt="Evidencia temporal de marcación"/><div className="camera-actions"><button type="button" onClick={()=>{onCapture(null);void startCamera()}}>Tomar otra</button><b>✓ Evidencia lista</b></div></>:<button type="button" className="camera-start" onClick={()=>void startCamera()}><Camera size={24}/>Abrir cámara dentro de la app</button>}
    {cameraError&&<small className="camera-error">{cameraError}</small>}
    <small>La captura se comprime y se envía directamente. No se guarda en la galería.</small>
  </div>
}

export function OperativePortal({
  role,
  session,
  initialAction = null,
  onViewPay,
}: {
  role: Role;
  session: Session;
  initialAction?: Action;
  onViewPay?: () => void;
}) {
  const [services, setServices] = useState<Service[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [shift, setShift] = useState<{
    id: string;
    clock_in: string;
    clock_out: string | null;
  } | null>(null);
  const [attendanceHistory,setAttendanceHistory]=useState<PersonalAttendance[]>([]);
  const [adjustmentMinutes, setAdjustmentMinutes] = useState<number | null>(null);
  const [holidays,setHolidays]=useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [selected, setSelected] = useState<Service | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [routeMessage,setRouteMessage]=useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [expenseReceipts,setExpenseReceipts]=useState<File[]>([]);
  const expenseDraftKey=`dcs_expense_draft_${session.user.id}`;
  const [form, setForm] = useState({
    service_id: "",
    client_id: "",
    vehicle_id: "",
    expense_date: localDateKey(),
    amount: "",
    concept: "",
    category: "Peaje",
    km: "",
    severity: "Media",
    description: "",
    correction_type: "Entrada",
    correction_time: new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16),
    status: "En ruta",
  });
  // La fecha operativa debe ser la fecha local del chofer. Con UTC, en Lima la
  // app cambiaba al día siguiente desde las 19:00 y dejaba de mostrar la ruta.
  const calendar = usePayCalendar(session.user.id);
  const { today, period: workerPayPeriod } = calendar;
  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError("");
    const [serviceResult, shiftResult, clientResult, vehicleResult, attendanceResult, holidayResult, adjustmentResult] =
      await Promise.all([
        supabase
          .from("services")
          .select(
            "id,service_date,scheduled_start,status,origin,destination,destination_lat,destination_lng,merchandise,km_start,km_end,vehicle_id,clients(name),vehicles(name,plate,current_km)",
          )
          .gte("service_date", today)
          .order("service_date")
          .order("scheduled_start")
          .limit(30),
        supabase
          .from("time_entries")
          .select("id,clock_in,clock_out")
          .eq("user_id", session.user.id)
          .eq("work_date", today)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("clients")
          .select("id,name")
          .eq("active", true)
          .order("name"),
        supabase
          .from("user_vehicle_assignments")
          .select("vehicle_id,vehicles(id,name,plate,current_km)")
          .eq("user_id", session.user.id)
          .eq("active", true),
        supabase
          .from("time_entries")
          .select("id,work_date,clock_in,clock_out,break_minutes")
          .eq("user_id",session.user.id)
          .gte("work_date",workerPayPeriod.start)
          .lte("work_date",workerPayPeriod.end)
          .order("work_date",{ascending:true}),
        supabase
          .from("holidays")
          .select("holiday_date,credited_hours")
          .eq("active",true)
          .gte("holiday_date",workerPayPeriod.start)
          .lte("holiday_date",workerPayPeriod.end),
        supabase.from("pay_period_adjustments").select("minutes")
          .eq("user_id", session.user.id).eq("period_start", workerPayPeriod.start).maybeSingle(),
      ]);
    if (attendanceResult.error || holidayResult.error || adjustmentResult.error) {
      setAdjustmentMinutes(null);
    } else {
      setAttendanceHistory((attendanceResult.data || []) as PersonalAttendance[]);
      setHolidays((holidayResult.data || []) as Holiday[]);
      setAdjustmentMinutes(adjustmentResult.data?.minutes ?? 0);
    }
    if (
      serviceResult.error ||
      shiftResult.error ||
      clientResult.error ||
      vehicleResult.error ||
      attendanceResult.error ||
      holidayResult.error
    )
      setError(
        serviceResult.error?.message ||
          shiftResult.error?.message ||
          clientResult.error?.message ||
          vehicleResult.error?.message ||
          attendanceResult.error?.message ||
          holidayResult.error?.message ||
          "No se pudo cargar la jornada.",
      );
    else {
      const availableServices = (serviceResult.data || []) as unknown as Service[];
      setServices(availableServices);
      setShift(shiftResult.data);
      const allowedClients = (clientResult.data || []).filter((client) =>
        expenseClientNames.some(
          (name) => normalizeName(name) === normalizeName(client.name),
        ),
      );
      setClients(
        allowedClients.sort(
          (a, b) =>
            expenseClientNames.findIndex(
              (name) => normalizeName(name) === normalizeName(a.name),
            ) -
            expenseClientNames.findIndex(
              (name) => normalizeName(name) === normalizeName(b.name),
            ),
        ) as Client[],
      );
      const assignedVehicles = (vehicleResult.data || [])
        .map(assignment => assignment.vehicles as unknown as Vehicle | null)
        .filter((vehicle): vehicle is Vehicle => Boolean(vehicle));
      // El auxiliar suele recibir la unidad a traves del servicio, aunque no
      // tenga una asignacion directa en user_vehicle_assignments.
      const serviceVehicles = availableServices
        .filter(service => service.service_date === today && service.vehicle_id && service.vehicles)
        .map(service => ({ id: service.vehicle_id!, ...service.vehicles! }));
      setVehicles([...new Map([...assignedVehicles,...serviceVehicles].map(vehicle=>[vehicle.id,vehicle])).values()]);
    }
    setLoading(false);
  }, [session.user.id, today, workerPayPeriod]);

  useEffect(() => {
    if (!calendar.loading) void loadData();
  }, [loadData, calendar.loading]);
  useEffect(() => {
    // initialAction puede abrir el gasto antes de que termine de cargar la
    // asignación. Mantener sincronizado el valor real evita mostrar una unidad
    // mientras internamente el formulario continúa vacío.
    if ((action === "fuel" || action === "expense") && !form.vehicle_id && vehicles[0]?.id) {
      setForm(current => ({ ...current, vehicle_id: vehicles[0].id }));
      setError(current => current.includes("asignarte una unidad") ? "" : current);
    }
  }, [action, form.vehicle_id, vehicles]);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const channel = client
      .channel(`driver-services-${session.user.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "services" }, () => {
        if (!action) void loadData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "time_entries", filter:`user_id=eq.${session.user.id}` }, () => {
        if (!action) void loadData();
      })
      .subscribe();
    // En iOS, abrir la camara o la fototeca dispara focus/visibilitychange.
    // No debemos recargar mientras hay un formulario abierto porque se
    // desmonta el input antes de que Safari entregue los archivos elegidos.
    const refresh = () => {
      if (!action && document.visibilityState === "visible") void loadData();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      void client.removeChannel(channel);
    };
  }, [action, loadData, session.user.id]);
  useEffect(() => {
    if (initialAction) open(initialAction);
  }, [initialAction]);
  useEffect(()=>{const closeOnBack=()=>setAction(null);window.addEventListener("popstate",closeOnBack);return()=>window.removeEventListener("popstate",closeOnBack)},[]);
  const activeShift = Boolean(shift?.clock_in && !shift.clock_out);
  const selectableVehicles = vehicles;
  const selectedVehicle = selectableVehicles.find(vehicle=>vehicle.id===form.vehicle_id);
  const completed = services.filter((s) => s.status === "Completado").length;
  const todayServices = services.filter(service => service.service_date === today);
  const isPending = (service: Service) => service.status !== "Completado" && service.status !== "Cancelado";
  const routeStops = todayServices.filter(service =>
    isPending(service) && service.destination_lat != null && service.destination_lng != null,
  );
  const agenda = [
    ...todayServices.filter(service => service.status === "En ruta"),
    ...todayServices.filter(service => service.status !== "En ruta" && isPending(service)),
    ...todayServices.filter(service => !isPending(service)),
    ...services.filter(service => service.service_date !== today),
  ];
  const elapsed = useMemo(
    () =>
      shift?.clock_in
        ? Math.max(0, Date.now() - new Date(shift.clock_in).getTime())
        : 0,
    [shift],
  );
  const hours = `${String(Math.floor(elapsed / 3600000)).padStart(2, "0")}:${String(Math.floor(elapsed / 60000) % 60).padStart(2, "0")}`;
  const personalAttendanceSummary = useMemo(
    () => summarizeWorkerPay(attendanceHistory, holidays, role, workerPayPeriod.weeks, today, adjustmentMinutes ?? 0),
    [attendanceHistory, holidays, role, workerPayPeriod, today, adjustmentMinutes],
  );

  function currentPosition() {
    return new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
  }

  function open(next: Action, service?: Service) {
    if(next==="km"&&role!=="Chofer")return;
    let draft:Partial<typeof form>={};
    if(next==="fuel"||next==="expense")try{draft=JSON.parse(localStorage.getItem(expenseDraftKey)||"{}") as Partial<typeof form>}catch{draft={}}
    setSelected(service || null);
    setAction(next);
    setError("");
    setMessage("");
    setReceipt(null);
    setExpenseReceipts([]);
    if(next)window.history.pushState({...window.history.state,dcsModal:true},"");
    setForm((f) => ({
      ...f,
      service_id: service?.id || "",
      client_id: draft.client_id || "",
      vehicle_id: next === "attendance" && role === "Chofer" ? "" : service?.vehicle_id || vehicles[0]?.id || "",
      expense_date: draft.expense_date || today,
      km: "",
      amount: draft.amount || "",
      concept: draft.concept || "",
      category: draft.category || (next === "fuel" ? "Gasolina" : "Peaje"),
      description: "",
      correction_type: shift?.clock_out ? "Salida" : "Entrada",
      correction_time: new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16),
      status:
        service?.status === "Programado"
          ? "Confirmado"
          : service?.status === "Confirmado"
            ? "En ruta"
            : "Completado",
    }));
  }

  useEffect(()=>{
    if(action!=="fuel"&&action!=="expense")return;
    localStorage.setItem(expenseDraftKey,JSON.stringify({client_id:form.client_id,expense_date:form.expense_date,amount:form.amount,concept:form.concept,category:form.category}));
  },[action,expenseDraftKey,form.amount,form.category,form.client_id,form.concept,form.expense_date]);

  function closeAction(){
    if(window.history.state?.dcsModal)window.history.back();else setAction(null);
  }

  function optimizeAssignedRoute(){
    setRouteMessage("");
    const withCoordinates=routeStops;
    if(withCoordinates.length<2){setRouteMessage("Para optimizar necesitas al menos dos puntos con coordenadas.");return}
    navigator.geolocation.getCurrentPosition(position=>{
      let current={lat:position.coords.latitude,lng:position.coords.longitude},remaining=[...withCoordinates],ordered:Service[]=[];
      while(remaining.length){let nearestIndex=0,nearestDistance=Infinity;remaining.forEach((service,index)=>{const distance=distanceKm(current,{lat:service.destination_lat!,lng:service.destination_lng!});if(distance<nearestDistance){nearestDistance=distance;nearestIndex=index}});const [nearest]=remaining.splice(nearestIndex,1);ordered.push(nearest);current={lat:nearest.destination_lat!,lng:nearest.destination_lng!}}
      setServices(current => {
        const byId = new Map(current.map(service => [service.id, service]));
        const order = ordered.map(service => byId.get(service.id)).filter((service): service is Service => Boolean(service));
        const orderedIds = new Set(order.map(service => service.id));
        return [...order, ...current.filter(service => !orderedIds.has(service.id))];
      });
      setRouteMessage(`Ruta optimizada por cercanía: ${ordered.length} puntos con coordenadas.`);
    },()=>setRouteMessage("No se pudo obtener tu ubicación para optimizar la ruta."),{enableHighAccuracy:true,timeout:10000});
  }

  const submitting = useRef(false);
  const pendingMark = useRef<{ file: File; path: string; shiftId: string | null; date: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    try {
      await saveAction();
    } catch {
      setError("No se pudo confirmar el guardado. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function saveAction() {
    if (!supabase) return;
    setSaving(true);
    setError("");
    let result: { error: { message: string } | null };
    let uploadedExpensePaths:string[]=[];
    if(action==="attendance-correction"){
      if(!shift){setError("No existe una marcación para corregir.");setSaving(false);return}
      if(form.description.trim().length<8){setError("Explica el error con al menos 8 caracteres.");setSaving(false);return}
      const proposedTime=form.correction_type==="Reabrir"?null:new Date(form.correction_time).toISOString();
      result=await supabase.from("attendance_correction_requests").insert({time_entry_id:shift.id,user_id:session.user.id,correction_type:form.correction_type,proposed_time:proposedTime,reason:form.description.trim(),original_clock_in:shift.clock_in,original_clock_out:shift.clock_out});
    } else if (action === "attendance") {
      if (!receipt) { setError("Debes tomar una foto para registrar la marcación."); return; }
      const odometer = form.km.trim() ? Number(form.km) : NaN;
      if (role === "Chofer" && (!form.vehicle_id || !Number.isFinite(odometer) || odometer < 0)) {
        setError("Selecciona la unidad e ingresa un kilometraje válido."); return;
      }
      let position: GeolocationPosition;
      try { position = await currentPosition(); } catch { setError("Activa el permiso de ubicación del navegador e inténtalo nuevamente."); return; }
      const shiftId = activeShift ? shift?.id ?? null : null;
      const previous = pendingMark.current;
      let evidencePath = previous?.file === receipt && previous.shiftId === shiftId && previous.date === today ? previous.path : "";
      if (!evidencePath) {
        const extension = receipt.name.split(".").pop()?.toLowerCase() || "jpg";
        evidencePath = session.user.id + "/" + today + "/" + (shiftId ? "salida" : "entrada") + "_" + crypto.randomUUID() + "." + extension;
        const upload = await supabase.storage.from("attendance-evidence").upload(evidencePath, receipt, { contentType: receipt.type, upsert: false });
        if (upload.error) { setError("No se pudo subir la evidencia: " + upload.error.message); return; }
        pendingMark.current = { file: receipt, path: evidencePath, shiftId, date: today };
      }
      const { latitude, longitude, accuracy } = position.coords;
      const mark = await supabase.rpc("save_attendance_mark", {
        mark_date: today, shift_id: shiftId, evidence_path: evidencePath, latitude, longitude, accuracy,
        target_vehicle_id: role === "Chofer" ? form.vehicle_id : null, odometer: role === "Chofer" ? odometer : null,
      });
      if (mark.error && !mark.error.code) {
        setError("La conexión se interrumpió antes de confirmar la marcación. Intenta de nuevo con la misma foto.");
        return;
      }
      if (mark.error) await supabase.storage.from("attendance-evidence").remove([evidencePath]);
      pendingMark.current = null;
      result = mark.error ? mark : mark.data ? mark : { error: { message: "No se confirmó la marcación." } };
    } else if(action==="km"){
      const odometer=Number(form.km);
      if(!form.vehicle_id){setError("Selecciona la unidad.");setSaving(false);return}
      if(!Number.isFinite(odometer)||odometer<0){setError("Ingresa un kilometraje válido.");setSaving(false);return}
      result=await supabase.rpc("record_vehicle_odometer",{target_vehicle_id:form.vehicle_id,odometer});
    } else if (action === "fuel" || action === "expense") {
      const assignedVehicleId = form.vehicle_id || vehicles[0]?.id || "";
      if(!form.client_id){setError("Selecciona el cliente antes de guardar el gasto.");setSaving(false);return}
      if (!assignedVehicleId) { setError("Administración debe asignarte una unidad antes de registrar gastos."); setSaving(false); return; }
      const expenseDate=form.expense_date;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)||expenseDate>today){setError("Selecciona una fecha válida que no sea posterior a hoy.");setSaving(false);return}
      const amount = Number(form.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000) { setError("El importe debe ser mayor a S/ 0 y menor o igual a S/ 10,000."); setSaving(false); return; }
      if (form.concept.trim().length < 4) { setError("Describe mejor el concepto del gasto."); setSaving(false); return; }
      if (!expenseReceipts.length) {
        setError("Toma o selecciona una foto del comprobante.");
        setSaving(false);
        return;
      }
      if (expenseReceipts.some(file=>!file.type.startsWith("image/"))) { setError("Todos los comprobantes deben ser imágenes."); setSaving(false); return; }
      if (expenseReceipts.some(file=>file.size > 8 * 1024 * 1024)) { setError("Cada imagen debe pesar como máximo 8 MB."); setSaving(false); return; }
      // Una misma unidad puede pagar varios peajes iguales el mismo día
      // (ida/vuelta o distintos puntos). El comprobante es la evidencia de
      // cada registro, por lo que no se deben bloquear por importe repetido.
      if (form.category !== "Peaje") {
        const duplicate = await supabase.from("expenses").select("id").eq("user_id",session.user.id).eq("expense_date",expenseDate).eq("vehicle_id",assignedVehicleId).eq("category",form.category).eq("amount",amount).eq("source_system","dcs_app").neq("status","Rechazado").limit(1);
        if (duplicate.error) { setError(duplicate.error.message); setSaving(false); return; }
        if (duplicate.data?.length) { setError(`Posible comprobante duplicado: ya registraste el ${new Date(`${expenseDate}T12:00:00`).toLocaleDateString("es-PE")} el mismo importe, tipo y unidad.`); setSaving(false); return; }
      }
      const receiptPaths:string[]=[];
      for(const file of expenseReceipts){
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const receiptPath = `${session.user.id}/${expenseDate}/${crypto.randomUUID()}.${extension}`;
      const upload = await supabase.storage
        .from("expense-receipts")
        .upload(receiptPath, file, {
          contentType: file.type,
          upsert: false,
        });
      if (upload.error) {
        if (receiptPaths.length) {
          await supabase.storage.from("expense-receipts").remove(receiptPaths);
        }
        setError(`No se pudo subir el comprobante: ${upload.error.message}`);
        setSaving(false);
        return;
      }
      receiptPaths.push(receiptPath);
      }
      uploadedExpensePaths=receiptPaths;
      result = await supabase.from("expenses").insert({
        expense_date: expenseDate,
        user_id: session.user.id,
        service_id: null,
        client_id: form.client_id,
        vehicle_id: assignedVehicleId,
        category: form.category,
        concept: form.concept,
          amount,
        receipt_url: receiptPaths[0],
        receipt_urls: receiptPaths,
        source_system: "dcs_app",
        status: "Pendiente",
      });
    } else if (action === "finding") {
      if(!form.vehicle_id){setError("Selecciona la unidad relacionada con la incidencia.");setSaving(false);return}
      result = await supabase.from("findings").insert({
        reported_by: session.user.id,
        service_id: null,
        vehicle_id: form.vehicle_id,
        category: "Operación",
        severity: form.severity,
        description: form.description,
        status: "Abierto",
      });
    } else {
      const odometer = Number(form.km);
      if (!form.service_id) { setError("Selecciona el punto que deseas actualizar."); setSaving(false); return; }
      if (!Number.isFinite(odometer) || odometer < 0) { setError("Ingresa un kilometraje válido."); setSaving(false); return; }
      result = await supabase.rpc("record_service_progress", {
        target_service_id: form.service_id,
        new_status: action === "progress" ? form.status : null,
        odometer,
      });
    }
    if (result.error) {
      if (uploadedExpensePaths.length) {
        await supabase.storage.from("expense-receipts").remove(uploadedExpensePaths);
      }
      setError(result.error.message);
    }
    else {
      if (action === "progress") {
        const expectedStatus = form.status;
        const verification = await supabase
          .from("services")
          .select("status,km_start,km_end")
          .eq("id", form.service_id)
          .single();
        if (verification.error || verification.data?.status !== expectedStatus) {
          setError(verification.error?.message || "El punto no confirmó el estado guardado. Inténtalo nuevamente.");
          setSaving(false);
          return;
        }
        setServices(current => current.map(service => service.id === form.service_id
          ? { ...service, status: verification.data.status, km_start: verification.data.km_start, km_end: verification.data.km_end }
          : service));
      }
      if(action==="fuel"||action==="expense")localStorage.removeItem(expenseDraftKey);
      closeAction();
      setMessage(action === "attendance" ? activeShift ? "Salida registrada con ubicación y evidencia." : "Entrada registrada con ubicación y evidencia." : action === "attendance-correction" ? "Solicitud enviada a administración para revisión." : "Registro guardado correctamente.");
      await loadData();
    }
    setSaving(false);
  }

  if (loading)
    return (
      <main className="content">
        <div className="empty-state">
          <SpinnerGap className="spin" size={30} />
          Cargando jornada…
        </div>
      </main>
    );
  return (
    <main className="content worker-route">
      {initialAction === "expense" ? (
        <section className="welcome operative">
          <h2>Gastos</h2>
          <button type="button" className="primary" onClick={() => open("expense")}><Receipt size={19} /> Registrar gasto</button>
        </section>
      ) : <section className="welcome operative">
        <div>
          <h2>Mi ruta</h2>
          <p>{activeShift ? "Jornada en curso" : shift?.clock_out ? "Jornada cerrada" : "Jornada sin iniciar"}</p>
        </div>
        <button
          disabled={saving || Boolean(shift?.clock_out)}
          className={activeShift ? "primary completed" : "primary"}
          onClick={() => open("attendance")}
        >
          {activeShift ? <CheckCircle size={19} /> : <Clock size={19} />}{" "}
          {activeShift
            ? "Cerrar jornada"
            : shift?.clock_out
              ? "Jornada finalizada"
              : "Iniciar jornada"}
        </button>
      </section>}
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
      {routeMessage&&<div className="module-success"><CheckCircle size={20}/>{routeMessage}</div>}
      {initialAction !== "expense" && <section className="operative-grid">
        <div className="schedule">
            <div className="section-heading">
            <div>
              <h3>Servicios asignados</h3>
            </div>
            <span className="route-actions">{todayServices.length > 0 && <b>{todayServices.length} hoy</b>}{role === "Chofer" && routeStops.length > 1 && <button type="button" onClick={optimizeAssignedRoute}><NavigationArrow size={16}/>Optimizar ruta</button>}</span>
          </div>
          {todayServices.length === 0 && <p className="worker-empty">No tienes servicios asignados para hoy.</p>}
          {agenda.map((s, i) => (
              <article className={`service ${s.status === "Completado" ? "service-completed" : ""}`} key={s.id}>
                <div className="timeline">
                  <strong>{s.scheduled_start?.slice(0, 5) || "—"}</strong>
                  <i className={i === 0 ? "current" : ""} />
                </div>
                <div className="service-main">
                  <div className="service-top">
                    <div>
                      <span>
                        {new Date(
                          `${s.service_date}T12:00:00`,
                        ).toLocaleDateString("es-PE")}
                      </span>
                      <h3>{s.clients?.name || "Cliente pendiente"}</h3>
                    </div>
                    <b
                      className={`status ${s.status === "Completado" ? "green-status" : s.status === "En ruta" ? "blue-status" : "amber-status"}`}
                    >
                      {s.status === "Completado" && <CheckCircle size={15} weight="fill" />} {s.status}
                    </b>
                  </div>
                  <p>
                    <MapPin size={17} />
                    {s.origin || "Origen pendiente"} →{" "}
                    {s.destination || "Destino pendiente"}
                  </p>
                  <p>
                    <Car size={17} />
                    {s.vehicles
                      ? `${s.vehicles.name} · ${s.vehicles.plate}`
                      : "Unidad pendiente"}
                  </p>
                  <div className="service-actions">
                    <button onClick={() => open("detail", s)}>
                      Ver detalle
                    </button>
                    {s.status !== "Completado" && s.status !== "Cancelado" && (
                      <button
                        className="primary small"
                        onClick={() => open("progress", s)}
                      >
                        Confirmar entrega de este punto
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
        </div>
        <aside className="quick-panel">
          {onViewPay && !calendar.loading && !calendar.excluded.has(session.user.id) && <section className="panel personal-hours-panel">
            <div className="personal-hours-heading">
              <div>
                <span>Pago estimado</span>
                {calendar.error || adjustmentMinutes == null ? <h3>No disponible</h3> : <>
                  <h3>S/ {personalAttendanceSummary.totalPay.toFixed(2)}</h3>
                  <small>{formatPayMinutes(personalAttendanceSummary.recognizedMinutes)} · {workerPayPeriod.label}</small>
                  {personalAttendanceSummary.adjustmentMinutes > 0 && <small>Incluye S/ {personalAttendanceSummary.adjustmentPay.toFixed(2)} de corrección</small>}
                </>}
              </div>
              <button type="button" className="secondary" onClick={onViewPay}>Ver mi pago</button>
            </div>
          </section>}
          {shift && <article className="panel shift">
            <span>MI JORNADA</span>
            <div className="shift-time">
              <Clock size={30} />
              <strong>{activeShift ? hours : "00:00"}</strong>
            </div>
            <div>
              <span>Ingreso</span>
              <b>
                {shift?.clock_in
                  ? new Date(shift.clock_in).toLocaleTimeString("es-PE", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "—"}
              </b>
            </div>
            <div>
              <span>Servicios completados</span>
              <b>
                {completed} de {services.length}
              </b>
            </div>
            {shift&&<button className="shift-correction" onClick={()=>open("attendance-correction")}><WarningCircle size={16}/>Reportar marcación incorrecta</button>}
          </article>}
          <article className="panel">
            <div className="panel-title">
              <div>
                <h3>Accesos rápidos</h3>
              </div>
            </div>
            <div className="quick-actions">
              {role==="Chofer"&&<button onClick={() => open("km")}>
                <Gauge size={24} />
                <span>Kilometraje</span>
              </button>}
              <button onClick={() => open("fuel")}>
                <GasPump size={24} />
                <span>Combustible</span>
              </button>
              <button onClick={() => open("expense")}>
                <Receipt size={24} />
                <span>Gasto</span>
              </button>
              <button onClick={() => open("finding")}>
                <WarningCircle size={24} />
                <span>Incidencia</span>
              </button>
            </div>
          </article>
        </aside>
      </section>}
      {action && (
        <div className="modal-backdrop" onMouseDown={closeAction}>
          <section
            className={action === "expense" || action === "fuel" ? "action-modal worker-expense-modal" : "action-modal"}
            role="dialog"
            aria-modal="true"
            aria-label={action === "expense" || action === "fuel" ? "Registrar gasto" : "Acción de jornada"}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button type="button" className="modal-close" aria-label="Cerrar formulario" onClick={closeAction}>
              <X size={20} />
            </button>
            {action === "detail" && selected ? (
              <>
                <span>DETALLE DEL SERVICIO</span>
                <h3>{selected.clients?.name || "Servicio"}</h3>
                <dl>
                  <dt>Ruta</dt>
                  <dd>
                    {selected.origin || "—"} → {selected.destination || "—"}
                  </dd>
                  <dt>Mercadería</dt>
                  <dd>{selected.merchandise || "Sin detalle"}</dd>
                  <dt>Unidad</dt>
                  <dd>
                    {selected.vehicles
                      ? `${selected.vehicles.name} · ${selected.vehicles.plate}`
                      : "Sin asignar"}
                  </dd>
                  <dt>Kilometraje</dt>
                  <dd>
                    {selected.km_start ?? "—"} / {selected.km_end ?? "—"}
                  </dd>
                </dl>
              </>
            ) : (
              <form onSubmit={submit}>
                <span>REGISTRO OPERATIVO</span>
                <h3>
                  {action === "km"
                    ? "Registrar kilometraje"
                    : action === "attendance-correction"
                      ? "Solicitar corrección"
                    : action === "attendance"
                      ? activeShift ? "Registrar salida" : "Registrar entrada"
                    : action === "fuel"
                      ? "Registrar combustible"
                      : action === "expense"
                        ? "Registrar gasto"
                        : action === "finding"
                          ? "Reportar incidencia"
                          : "Actualizar servicio"}
                </h3>
                {error&&<div className="module-error"><WarningCircle size={18}/>{error}</div>}
                {action !== "attendance" && action !== "attendance-correction" && action !== "fuel" && action !== "expense" && action !== "km" && action !== "finding" && (
                  <label>
                    Servicio
                    <select
                      required
                      value={form.service_id}
                      onChange={(e) =>
                        setForm({ ...form, service_id: e.target.value })
                      }
                    >
                      <option value="">Seleccionar</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.clients?.name || "Servicio"} · {s.service_date}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {(action === "km" || action === "finding")&&<label>Unidad<select required value={form.vehicle_id} onChange={e=>setForm({...form,vehicle_id:e.target.value})}><option value="">Seleccionar unidad</option>{selectableVehicles.map(vehicle=><option key={vehicle.id} value={vehicle.id}>{vehicle.name} · {vehicle.plate}</option>)}</select></label>}
                {action === "attendance" && role === "Chofer" && <label>Unidad para esta jornada<select required value={form.vehicle_id} onChange={e=>setForm({...form,vehicle_id:e.target.value,km:""})}><option value="">Seleccionar unidad</option>{selectableVehicles.map(vehicle=><option key={vehicle.id} value={vehicle.id}>{vehicle.name} · {vehicle.plate}</option>)}</select><small>{selectedVehicle?`Último kilometraje de esta unidad: ${Number(selectedVehicle.current_km).toLocaleString("es-PE")} km.`:"Elige una de las unidades asignadas por administración."}</small></label>}
                {action === "attendance" && <div className="attendance-proof"><MapPin size={25}/><div><strong>Ubicación obligatoria</strong><p>Al guardar solicitaremos tu ubicación GPS exacta.</p></div><div className="receipt-picker"><strong>Foto tomada ahora</strong><AttendanceCamera file={receipt} onCapture={setReceipt}/></div></div>}
                {action === "attendance-correction"&&<><div className="attendance-correction-note"><WarningCircle size={20}/><p>La marcación original no se elimina. Administración revisará esta solicitud y quedará registrada en la auditoría.</p></div><label>¿Qué deseas corregir?<select value={form.correction_type} onChange={e=>setForm({...form,correction_type:e.target.value})}><option>Entrada</option><option>Salida</option>{shift?.clock_out&&<option>Reabrir</option>}</select></label>{form.correction_type!=="Reabrir"&&<label>Hora correcta<input type="datetime-local" required value={form.correction_time} onChange={e=>setForm({...form,correction_time:e.target.value})}/></label>}<label>Motivo<textarea required minLength={8} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Explica qué marcaste por error y cuál es la corrección…"/></label></>}
                {(action === "km" || action === "progress" || (action === "attendance" && role === "Chofer")) && (
                  <label>
                    Kilometraje actual
                    <input
                      type="number"
                      min={selectedVehicle?.current_km ?? 0}
                      step="0.1"
                      required
                      value={form.km}
                      onChange={(e) => setForm({ ...form, km: e.target.value })}
                    />
                  </label>
                )}
                {action === "progress" && (
                  <label>
                    Estado de este punto
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value })
                      }
                    >
                      <option>Confirmado</option>
                      <option>En ruta</option>
                      <option>Completado</option>
                    </select>
                  </label>
                )}
                {(action === "fuel" || action === "expense") && (
                  <>
                    <label>
                      Tipo
                      <select
                        value={form.category}
                        onChange={(e) =>
                          setForm({ ...form, category: e.target.value })
                        }
                      >
                        {[
                          "Gasolina",
                          "Petróleo",
                          "GLP",
                          "Peaje",
                          "Estacionamiento",
                          "Mantenimiento",
                          "Otro",
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Importe S/
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={form.amount}
                        onChange={(e) =>
                          setForm({ ...form, amount: e.target.value })
                        }
                      />
                    </label>
                    <div className="receipt-picker">
                      <strong>Foto del comprobante</strong>
                      <div>
                        <label className="receipt-option">
                          <Camera size={21} /> Tomar foto
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            multiple
                            onChange={(e) => setExpenseReceipts(current=>[...current,...Array.from(e.target.files||[])].slice(0,10))}
                          />
                        </label>
                        <label className="receipt-option">
                          <ImageSquare size={21} /> Galería o archivos
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={(e) => setExpenseReceipts(current=>[...current,...Array.from(e.target.files||[])].slice(0,10))}
                          />
                        </label>
                      </div>
                      {expenseReceipts.length>0 && <b className="receipt-selected">✓ {expenseReceipts.length} de 10 comprobantes seleccionados</b>}
                      <small>
                        Toma una foto clara donde se vean fecha, importe y
                        proveedor.
                      </small>
                    </div>
                    <label>
                      Fecha del gasto
                      <input
                        type="date"
                        required
                        max={today}
                        value={form.expense_date}
                        onChange={(e) =>
                          setForm({ ...form, expense_date: e.target.value })
                        }
                      />
                      <small>Usa la fecha impresa en el comprobante.</small>
                    </label>
                    <label>
                      Cliente
                      <select
                        required
                        value={form.client_id}
                        onInvalid={()=>setError("Selecciona el cliente antes de guardar el gasto.")}
                        onChange={(e) =>
                          setForm({ ...form, client_id: e.target.value })
                        }
                      >
                        <option value="">Seleccionar cliente</option>
                        {clients.map((client) => (
                          <option key={client.id} value={client.id}>
                            {client.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Unidad
                      {vehicles.length>1?<select required value={form.vehicle_id} onChange={event=>setForm({...form,vehicle_id:event.target.value})}><option value="">Seleccionar unidad</option>{vehicles.map(vehicle=><option key={vehicle.id} value={vehicle.id}>{vehicle.name} · {vehicle.plate}</option>)}</select>:vehicles.length===1?<div className="assigned-unit"><Car size={18}/><strong>{vehicles[0].name} · {vehicles[0].plate}</strong><small>Unidad asignada por administración</small></div>:<div className="module-error">No tienes una unidad asignada. Comunícate con administración.</div>}
                    </label>
                    <label>
                      Concepto
                      <input
                        required
                        placeholder={
                          form.category === "Peaje"
                            ? "Ej.: Peaje Lurín"
                            : form.category === "Estacionamiento"
                              ? "Ej.: Estacionamiento Centro Cívico"
                              : form.category === "Mantenimiento"
                                ? "Ej.: Lavada de van"
                                : "Ej.: lugar o motivo del gasto"
                        }
                        value={form.concept}
                        onChange={(e) =>
                          setForm({ ...form, concept: e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
                {action === "finding" && (
                  <>
                    <label>
                      Severidad
                      <select
                        value={form.severity}
                        onChange={(e) =>
                          setForm({ ...form, severity: e.target.value })
                        }
                      >
                        <option>Baja</option>
                        <option>Media</option>
                        <option>Alta</option>
                        <option>Crítica</option>
                      </select>
                    </label>
                    <label>
                      Descripción
                      <textarea
                        required
                        value={form.description}
                        onChange={(e) =>
                          setForm({ ...form, description: e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
                <div className="form-actions">
                  <button type="button" onClick={closeAction}>
                    Cancelar
                  </button>
                  <button className="primary" disabled={saving}>
                    {saving ? "Guardando…" : action === "attendance" ? activeShift ? "Marcar salida" : "Marcar entrada" : action === "attendance-correction" ? "Enviar solicitud" : action === "fuel" || action === "expense" ? "Guardar gasto" : "Guardar"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
