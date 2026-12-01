type ServiceReading = {
  service_date: string;
  status: string;
  km_start: number | null;
  km_end: number | null;
  source_plate?: string | null;
  vehicles: { name: string; plate: string } | null;
  clients: { name: string } | null;
};

export function splitServiceClients(name: string) {
  return name.split(/\s+(?:\+|\/|-)\s+|\s*,\s*/).map(value => value.trim()).filter(Boolean);
}

export function summarizeMileage(rows: ServiceReading[]) {
  const units = new Map<string, { label: string; km: number; trips: number; missing: number }>();
  const clients = new Map<string, number>();
  const readings = new Map<string, Map<string, { start: number; end: number; clients: string[] }[]>>();
  for (const row of rows) {
    if (row.status === "Cancelado") continue;
    const plate = row.vehicles?.plate || row.source_plate || "";
    const unitKey = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const unit = units.get(unitKey) || { label: plate || "Sin unidad", km: 0, trips: 0, missing: 0 };
    units.set(unitKey, unit);
    const start = Number(row.km_start), end = Number(row.km_end);
    if (!unitKey || row.km_start == null || row.km_end == null || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      unit.missing++;
      continue;
    }
    const byDate = readings.get(unitKey) || new Map();
    readings.set(unitKey, byDate);
    const intervals = byDate.get(row.service_date) || [];
    intervals.push({ start, end, clients: splitServiceClients(row.clients?.name || "") });
    byDate.set(row.service_date, intervals);
  }
  for (const [unitKey, byDate] of readings) {
    const unit = units.get(unitKey)!;
    for (const intervals of byDate.values()) {
      intervals.sort((a, b) => a.start - b.start || a.end - b.end);
      let km = 0;
      let lastEnd = 0;
      const namedClients = new Set(intervals.flatMap(row => row.clients));
      const principalCandidates = new Set(intervals
        .filter(row => row.clients.length > 0 && [...namedClients].every(client => row.clients.includes(client)))
        .map(row => row.clients[0]));
      for (const interval of intervals) {
        km += Math.max(0, interval.end - Math.max(lastEnd, interval.start));
        lastEnd = Math.max(lastEnd, interval.end);
      }
      unit.km += km;
      unit.trips++;
      const principal = principalCandidates.size === 1 ? [...principalCandidates][0] : "Sin cliente principal confirmado";
      if (km > 0) clients.set(principal, (clients.get(principal) || 0) + km);
    }
  }
  const unitsByKm = [...units.values()].sort((a, b) => b.km - a.km || a.label.localeCompare(b.label));
  return {
    units: unitsByKm,
    clients: [...clients.entries()].sort((a, b) => b[1] - a[1]),
    totalKm: unitsByKm.reduce((sum, unit) => sum + unit.km, 0),
    recorded: unitsByKm.reduce((sum, unit) => sum + unit.trips, 0),
  };
}

export function expenseWeek(date: string, weeksBack = 0) {
  const monday = new Date(`${date}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - weeksBack * 7);
  return monday.toISOString().slice(0, 10);
}

export function sumExpenses<T extends { amount: number }>(rows: T[], group: (row: T) => string) {
  const groups = new Map<string, number>();
  for (const row of rows) {
    const key = group(row);
    groups.set(key, (groups.get(key) || 0) + Number(row.amount));
  }
  return [...groups.entries()].sort((a, b) => b[1] - a[1]);
}
