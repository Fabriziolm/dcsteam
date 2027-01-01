const dayMs = 86_400_000;
const nextCycle = "2027-01-04";

export function limaDate() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima" }).format(new Date());
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function payDateLabel(date: string) {
  return new Date(date).toLocaleDateString("es-PE", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

export function getWorkerPayPeriod(date: string) {
  const cycle = Math.max(0, Math.floor((Date.parse(date) - Date.parse(nextCycle)) / (28 * dayMs)));
  const start = date < "2026-11-30" ? "2026-11-02" : date < nextCycle ? "2026-11-30" : addDays(nextCycle, cycle * 28);
  const end = start === "2026-11-02" ? "2026-11-27" : start === "2026-11-30" ? "2027-01-01" : addDays(start, 27);
  const weeks = Array.from({ length: start === "2026-11-30" ? 5 : 4 }, (_, index) => {
    const weekStart = addDays(start, index * 7);
    const weekEnd = addDays(weekStart, 6);
    return { start: weekStart, end: weekEnd < end ? weekEnd : end };
  });
  return { start, end, weeks, label: `${payDateLabel(start)} al ${payDateLabel(end)}` };
}

export function workerPayPeriods(date: string) {
  const periods = [getWorkerPayPeriod(date)];
  while (periods[0].start > "2026-11-02") {
    periods.unshift(getWorkerPayPeriod(addDays(periods[0].start, -1)));
  }
  return periods.reverse();
}

export type PaySettlement = {
  user_id: string;
  period_start: string;
  period_end: string;
  paid_on: string;
  amount_paid: number;
};

export function openWorkerPayPeriod(today: string, settlements: readonly PaySettlement[]) {
  const current = getWorkerPayPeriod(today);
  const settled = settlements.some(row => row.period_start === current.start
    && row.period_end === current.end && row.paid_on <= today);
  if (!settled) return current;
  // El cierre puede incluir un feriado pagado por adelantado. La siguiente
  // semana empieza el lunes incluso cuando el corte anterior termina un viernes.
  return getWorkerPayPeriod(addDays(current.weeks[current.weeks.length - 1].start, 7));
}

type Attendance = {
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  break_minutes: number;
};

type Holiday = { holiday_date: string; credited_hours: number };
type DateRange = { start: string; end: string };

export type PayAdjustment = { user_id: string; minutes: number };

export function formatPayMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ") || "0 h";
}

const mealAmount = 20;

export function getClosedShift(row: Attendance) {
  if (!row.clock_in || !row.clock_out) return null;
  const minutes = Math.max(0, Math.round(
    (Date.parse(row.clock_out) - Date.parse(row.clock_in)) / 60000,
  ) - Number(row.break_minutes || 0));
  return { minutes, lunch: minutes > 10 * 60, dinner: minutes > 12 * 60 };
}

export function summarizeWorkerPay(
  rows: Attendance[],
  holidays: Holiday[],
  role: "Chofer" | "Auxiliar",
  weeks: readonly DateRange[],
  through: string,
  adjustmentMinutes = 0,
) {
  const includesDate = (date: string) =>
    date <= through && weeks.some(({ start, end }) => date >= start && date <= end);
  const workedDates = new Set<string>();
  let ordinaryMinutes = 0;
  let extraMinutes = 0;
  let lunches = 0;
  let dinners = 0;
  let days = 0;
  let pendingDays = 0;

  for (const row of rows) {
    if (!includesDate(row.work_date) || !row.clock_in) continue;
    const shift = getClosedShift(row);
    if (!shift) {
      pendingDays++;
      continue;
    }
    ordinaryMinutes += Math.min(shift.minutes, 480);
    extraMinutes += Math.max(0, shift.minutes - 480);
    if (shift.lunch) lunches++;
    if (shift.dinner) dinners++;
    workedDates.add(row.work_date);
    days++;
  }

  const holidayMinutes = holidays
    .filter(({ holiday_date }) => includesDate(holiday_date)
      && new Date(`${holiday_date}T12:00:00Z`).getUTCDay() !== 0
      && !workedDates.has(holiday_date))
    .reduce((sum, holiday) => sum + Number(holiday.credited_hours) * 60, 0);
  const rate = role === "Chofer" ? 10.41 : 1500 / 24 / 8;
  // A period correction is paid once, outside the shift and meal calculations.
  const recognizedMinutes = ordinaryMinutes + extraMinutes + holidayMinutes + adjustmentMinutes;
  const adjustmentPay = adjustmentMinutes / 60 * rate;
  const basePay = recognizedMinutes / 60 * rate;
  const lunchPay = lunches * mealAmount;
  const dinnerPay = dinners * mealAmount;
  return {
    rate, recognizedMinutes, ordinaryMinutes, extraMinutes, holidayMinutes,
    adjustmentMinutes, adjustmentPay,
    days, pendingDays, lunches, dinners, basePay, lunchPay, dinnerPay,
    totalPay: basePay + lunchPay + dinnerPay,
  };
}
