import type { SupabaseClient } from "@supabase/supabase-js";
import { readFinancialRows } from "./financial-summary";

type Dispatch = {
  id: string;
  service_date: string;
  status: string;
  source_system: string | null;
  service_assignments: { user_id: string }[];
};

type Checkout = { service_id: string | null; user_id: string };

export function readDispatchCheckouts(client: SupabaseClient, today: string) {
  return readFinancialRows<Checkout, Error>((start, end) => client.from("time_entries")
    .select("service_id,user_id").eq("work_date", today).not("clock_out", "is", null)
    .order("id").range(start, end));
}

export function dispatchReadyToBill(dispatch: Dispatch, today: string, checkouts: Checkout[]) {
  if (dispatch.status === "Cancelado" || dispatch.service_date > today) return false;
  if (dispatch.status === "Completado") return true;
  if (dispatch.source_system === "google_sheets" && dispatch.service_date < today) return true;
  return dispatch.service_date === today && checkouts.some(checkout =>
    checkout.service_id === dispatch.id ||
    (!checkout.service_id && dispatch.service_assignments.some(assignment => assignment.user_id === checkout.user_id)));
}
