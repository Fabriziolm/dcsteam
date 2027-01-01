import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getWorkerPayPeriod, openWorkerPayPeriod, summarizeWorkerPay, workerPayPeriods } from "./worker-pay-period";

const week = { start: "2026-12-14", end: "2026-12-20" };

function shift(date: string, minutes: number, breakMinutes = 0) {
  const clockIn = `${date}T14:00:00-05:00`;
  return {
    work_date: date,
    clock_in: clockIn,
    clock_out: new Date(Date.parse(clockIn) + minutes * 60_000).toISOString(),
    break_minutes: breakMinutes,
  };
}

const settled = {
  user_id: "test", period_start: "2026-11-30", period_end: "2027-01-01",
  paid_on: "2026-12-31", amount_paid: 1000,
};

test("El pago anticipado abre enero sin perder el último corte ni adelantar otros períodos", () => {
  assert.equal(openWorkerPayPeriod("2026-12-30", [settled]).start, settled.period_start);
  assert.equal(openWorkerPayPeriod("2026-12-31", []).start, settled.period_start);
  for (const today of ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-31"]) {
    const period = openWorkerPayPeriod(today, [settled]);
    assert.equal(period.start, "2027-01-04");
    assert.equal(period.end, "2027-01-31");
    assert.deepEqual(workerPayPeriods(period.start).map(p => p.start), ["2027-01-04", "2026-11-30", "2026-11-02"]);
  }
  assert.equal(openWorkerPayPeriod("2027-02-01", [settled]).start, "2027-02-01");
});

for (const role of ["Chofer", "Auxiliar"] as const) {
  test(`${role} conserva Año Nuevo en el cierre y solo suma las nuevas marcaciones desde el lunes`, () => {
    const holidays = [{ holiday_date: settled.period_end, credited_hours: 8 }];
    const history = getWorkerPayPeriod(settled.period_start);
    const holiday = summarizeWorkerPay([], holidays, role, history.weeks, settled.period_end);
    assert.equal(holiday.totalPay.toFixed(2), role === "Chofer" ? "83.28" : "62.50");
    const current = openWorkerPayPeriod(settled.paid_on, [settled]);
    const rows = [shift("2026-12-31", 780), shift("2027-01-04", 480)];
    for (const today of [settled.paid_on, settled.period_end, "2027-01-03"]) {
      const pay = summarizeWorkerPay(rows, holidays, role, current.weeks, today);
      assert.equal(pay.recognizedMinutes, 0);
      assert.equal(pay.totalPay, 0);
    }
    const monday = summarizeWorkerPay(rows, holidays, role, current.weeks, "2027-01-04");
    assert.equal(monday.days, 1);
    assert.equal(monday.holidayMinutes, 0);
    assert.equal(monday.recognizedMinutes, 480);
    assert.equal(monday.totalPay, 8 * monday.rate);
  });
}

for (const role of ["Chofer", "Auxiliar"] as const) {
  test(`${role} recibe la cena solo al superar 12 horas netas, además del almuerzo`, () => {
    const rate = role === "Chofer" ? 10.41 : 1500 / 24 / 8;
    for (const [minutes, lunch, dinner] of [
      [600, 0, 0], [601, 20, 0], [719, 20, 0], [720, 20, 0], [721, 20, 20], [900, 20, 20],
    ]) {
      const row = shift(week.start, minutes + 30, 30);
      const pay = summarizeWorkerPay([row], [], role, [week], week.end);
      assert.equal(pay.recognizedMinutes, minutes);
      assert.equal(pay.lunchPay, lunch);
      assert.equal(pay.dinnerPay, dinner);
      assert.equal(pay.totalPay, minutes / 60 * rate + lunch + dinner);
    }
  });
}

test("Las cenas se cuentan por jornada cerrada del período, sin sumar horas de distintos días", () => {
  const rows = [
    shift("2026-12-13", 780),
    shift("2026-12-14", 780),
    shift("2026-12-15", 810),
    shift("2026-12-16", 480),
    shift("2026-12-17", 480),
    { ...shift("2026-12-18", 780), clock_out: null },
    shift("2026-12-20", 780),
  ];
  const holidays = [{ holiday_date: "2026-12-19", credited_hours: 13 }];
  const pay = summarizeWorkerPay(rows, holidays, "Auxiliar", [week], "2026-12-19");
  assert.equal(pay.days, 4);
  assert.equal(pay.pendingDays, 1);
  assert.equal(pay.lunches, 2);
  assert.equal(pay.dinners, 2);
  assert.equal(pay.dinnerPay, 40);
  assert.equal(pay.totalPay, pay.basePay + 80);
});

test("El adicional se paga una sola vez por período sin alterar jornadas, comidas ni horas extra", () => {
  const rows = [shift("2026-12-14", 570), shift("2026-12-21", 710)];
  const weeks = [week, { start: "2026-12-21", end: "2026-12-27" }];
  for (const role of ["Chofer", "Auxiliar"] as const) {
    const minutes = role === "Chofer" ? 90 : 60;
    const pay = summarizeWorkerPay(rows, [], role, weeks, "2026-12-27", minutes);
    const original = summarizeWorkerPay(rows, [], role, weeks, "2026-12-27");
    assert.equal(pay.days, 2);
    assert.equal(pay.lunches, 1);
    assert.equal(pay.dinners, 0);
    assert.equal(pay.extraMinutes, original.extraMinutes);
    assert.equal(pay.recognizedMinutes, original.recognizedMinutes + minutes);
    assert.equal(pay.adjustmentPay.toFixed(2), role === "Chofer" ? "15.62" : "7.81");
    assert.ok(Math.abs(pay.totalPay - original.totalPay - pay.adjustmentPay) < 1e-8);
    const separate = summarizeWorkerPay(rows, [], role, [], "2026-12-27", minutes);
    assert.equal(separate.totalPay, pay.adjustmentPay);
    assert.equal(separate.days, 0);
    assert.equal(original.adjustmentPay, 0);
  }
});
