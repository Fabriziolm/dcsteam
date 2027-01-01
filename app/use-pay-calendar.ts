"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  getWorkerPayPeriod, limaDate, openWorkerPayPeriod, workerPayPeriods, type PaySettlement,
} from "../lib/worker-pay-period";

export function usePayCalendar(userId?: string) {
  const [today, setToday] = useState(limaDate);
  const [selected, selectPeriod] = useState<string | null>(null);
  const [settlements, setSettlements] = useState<PaySettlement[]>([]);
  const [excluded, setExcluded] = useState(new Set<string>());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const refreshDate = () => setToday(limaDate());
    const timer = window.setInterval(refreshDate, 60_000);
    document.addEventListener("visibilitychange", refreshDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshDate);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    setLoading(true);
    const payments = supabase.from("pay_period_settlements")
      .select("user_id,period_start,period_end,paid_on,amount_paid").lte("paid_on", today);
    const accounts = supabase.from("payroll_exclusions").select("user_id");
    if (userId) {
      payments.eq("user_id", userId);
      accounts.eq("user_id", userId);
    }
    void Promise.all([payments, accounts]).then(([paid, exclusions]) => {
      if (cancelled) return;
      setError((paid.error || exclusions.error)?.message || "");
      setSettlements(paid.data ?? []);
      setExcluded(new Set((exclusions.data ?? []).map(row => row.user_id)));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [today, userId]);

  const active = useMemo(() => openWorkerPayPeriod(today, settlements), [today, settlements]);
  const start = selected ?? active.start;
  const period = useMemo(() => getWorkerPayPeriod(start), [start]);
  const periods = useMemo(() => workerPayPeriods(active.start), [active.start]);
  const paid = useMemo(() => new Map(settlements
    .filter(row => row.period_start === period.start && row.period_end === period.end)
    .map(row => [row.user_id, row])), [period, settlements]);
  return { today, period, periods, selectPeriod, paid, excluded, loading, error };
}
